# Pizzalicious application details

For the short setup checklist, start with [the workshop README](../README.md).

Two Function Apps demonstrate synchronous versus buffered order processing:

```text
POST /api/pizzaorderintake
  BYPASS_SERVICE_BUS=false -> Service Bus orders queue -> processor -> Azure SQL
  BYPASS_SERVICE_BUS=true  -> processor HTTP endpoint   -> Azure SQL
```

The processor only validates the internal order envelope, optionally spins the CPU,
and inserts the order. Both triggers call the same processing code. Intake returns
**202 accepted** only after a successful queue send, or **200 completed** only after
the direct processor confirms the SQL write. Dependency failures return an error;
queue processing failures throw for retries and eventual dead-lettering.

## Provision and deploy

1. Follow [the infrastructure instructions](../terraform/README.md), including SQL
   bootstrap in each participant database and grants only for its **processor**
   identity. Terraform sets each processor's `SQL_DATABASE` to its own database.
   Use only synthetic order data.
2. From `code`, run `npm ci` and `npm test` (Node.js 22+). Install Azure Functions
   Core Tools v4 and authenticate the Azure CLI. Publish the **same project** to both
   app names from the Azure portal:

   ```powershell
   Set-Location .\code
   npm ci
   npm test
   func azure functionapp publish "<intake-app-name>" --no-build
   func azure functionapp publish "<processor-app-name>" --no-build
   ```

   Terraform disables the processor triggers in intake and disables intake in the
   processor app. There are two apps and three trigger definitions: HTTP intake,
   queue processor, and a function-key-protected HTTP adapter for the same processor.
   `node_modules` must be included in this no-build deployment.
3. Configure `PROCESSOR_FUNCTION_KEY` on the **intake** app using a processor host
   key. Treat it as a secret; do not commit it or put it in a URL:

   ```powershell
   $processorKey = az functionapp keys list --resource-group "<participant-resource-group>" --name "<processor-app-name>" --query "functionKeys.default" -o tsv
   if ($LASTEXITCODE -ne 0 -or -not $processorKey) { throw "Cannot retrieve processor key." }
   az functionapp config appsettings set --resource-group "<participant-resource-group>" --name "<intake-app-name>" --settings "PROCESSOR_FUNCTION_KEY=$processorKey" --output none
   Remove-Variable processorKey
   ```

   `PROCESSOR_URL` is provided by Terraform. Rotate the key and update intake together.
   SQL and Service Bus use managed identity, not this key.

## Workshop toggles

Change these Function App environment settings in the Azure portal (changes restart
the app), or use `az functionapp config appsettings set`:

| App | Setting | Default | Effect |
| --- | --- | --- | --- |
| Intake | `BYPASS_SERVICE_BUS` | `false` | `true`: call processor HTTP and wait; `false`: queue |
| Processor | `ENABLE_BUSY_WAIT` | `false` | `true`: spin the Node.js CPU before saving |
| Processor | `PROCESSING_DELAY_MS` | `10000` | Busy-wait duration, integer 0-120000 ms |

Use the literal strings `true` and `false`. Invalid settings fail explicitly.
Terraform preserves portal changes to the two toggles and processor key; it still
manages the delay duration through `processing_delay_ms`.

**This is a real CPU busy wait, not simulated nonblocking I/O.** It blocks the
processor's Node.js event loop and can delay other HTTP calls. It is intentionally
unsuitable for production. The .NET Functions host manages queue locks separately;
the queue trigger uses one concurrent call, no prefetch, and five minutes of lock
renewal. Validate lock renewal under your chosen load before the workshop.

1. Enable the busy wait on the processor; wait for restart and drain old messages.
2. Set intake bypass to `true`. Submit an order and observe that response time
   includes the busy wait and SQL write.
3. Set bypass to `false`. Submit the same payload. Observe the faster **202** response
   and a later database insert. Acknowledgement does **not** mean processing completed.
4. Compare a bounded burst in each mode: queue depth buffers work while the processor
   drains it. All intake apps share one B3 plan; all processor apps share a separate B3
   plan. Processor busy waits no longer compete with intake for the same plan's CPU,
   but processors still share capacity across participants. Service Bus buffers work;
   it does not add SQL capacity.

Example request (from the repository root):

```powershell
$body = Get-Content .\testing\pizzaorder.json -Raw
Invoke-RestMethod -Method Post -Uri "https://<intake-app-name>.azurewebsites.net/api/pizzaorderintake" -ContentType "application/json" -Body $body
```

Keep the returned `orderId` and inspect that participant's database as an authorized
administrator:

```sql
SELECT order_id, participant_id, processing_mode, order_time, processed_at
FROM dbo.pizzaorders
ORDER BY processed_at DESC;
```

Queue retries use the same UUID; SQL treats an existing order UUID primary key as
an already-completed delivery. Other SQL errors propagate. New HTTP submissions generate new UUIDs: retrying a request
after an ambiguous network failure may create another order. There is no status API.

Names and addresses are required strings limited to 200/500 characters. Pizzas may
be an array, a JSON-encoded array, or a name-to-quantity object. Unlike the old samples,
invalid pizza entries and invalid supplied timestamps return 400 rather than being
silently discarded/replaced. `orderTime` is optional and defaults to now.

## Local checks

Run `npm test` from `code`. Tests cover routing, acknowledgement timing, dependency
failures, input validation, and the optional blocking delay. They do not prove Azure
RBAC, HTTP keys, SQL idempotency, or queue lock renewal; verify those against your deployed
workshop before participants arrive.

For local execution, copy `code/local.settings.example.json` to
`code/local.settings.json`, fill the placeholders, run Azurite, sign in with `az login`,
and run `func start` from `code`. Your development identity needs queue sender/receiver
roles and SQL grants. Core Tools disables HTTP key enforcement locally by default.
