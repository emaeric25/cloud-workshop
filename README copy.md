# Workshop setup checklist

Run commands in PowerShell from the repository root. Stop on errors.

## 1. Prepare

Install Azure CLI, Terraform 1.6+, Node.js 22+, Functions Core Tools v4, and ODBC
`sqlcmd`. Check [permissions and prerequisites](terraform/README.md#prerequisites-and-boundaries).
Protect Terraform state and use synthetic customer data only.

## 2. Create the infrastructure

```powershell
az login
Copy-Item .\terraform\values.tfvars .\terraform\workshop.local.tfvars
```

Edit `terraform/workshop.local.tfvars`: set subscription, region, SQL administrator,
and participant IDs. Add your public IP to `sql_admin_firewall_rules`.
Set `frontend_origins` if using a browser frontend.

```powershell
az account set --subscription "<subscription-id>"
terraform -chdir=terraform init
terraform -chdir=terraform plan -var-file="workshop.local.tfvars" -out="workshop.tfplan"
terraform -chdir=terraform apply "workshop.tfplan"
```

**Review before applying.** In the Azure portal, note the SQL server hostname and
each participant's database name (`pizzalicious-<participant-id>`), resource group,
intake app name, and processor app name.

## 3. Prepare SQL

As the Entra SQL administrator, run both commands **in each participant's database**,
granting access only to that participant's processor:

```powershell
sqlcmd -S "tcp:<sql-server-hostname>,1433" -d "pizzalicious-<participant-id>" -G -U "<admin-upn>" -b -i .\terraform\bootstrap.sql
sqlcmd -S "tcp:<sql-server-hostname>,1433" -d "pizzalicious-<participant-id>" -G -U "<admin-upn>" -b -i .\terraform\grant-participant.sql -v "ProcessorFunctionName=<processor-app-name>"
```

Do not rerun blindly: existing tables/users cause errors. New identities may need
time to propagate.

Existing shared database? Read [migration precautions](terraform/README.md#existing-deployments)
before applying: Terraform will propose deleting it; data is not copied automatically.

## 4. Deploy the functions

Install and test once; if successful, publish to **both apps for each participant**:

```powershell
Set-Location .\code
npm ci
npm test
func azure functionapp publish "<processor-app-name>" --no-build
func azure functionapp publish "<intake-app-name>" --no-build
Set-Location ..
```

In the Azure portal:

1. Copy the **processor** app's default host key from **App keys**.
2. Set the **intake** environment setting `PROCESSOR_FUNCTION_KEY` to that key.
3. Check intake's `PROCESSOR_URL` points to its processor app. Save.

Never share or commit the key.

## 5. Verify the demo

Set these environment settings in the Azure portal; wait for each app restart:

| App | Setting | Value |
| --- | --- | --- |
| Processor | `ENABLE_BUSY_WAIT` | `true` |
| Processor | `PROCESSING_DELAY_MS` | `10000` |
| Intake | `BYPASS_SERVICE_BUS` | `true` first, then `false` |

```powershell
Invoke-WebRequest -Method Post -Uri "https://<intake-app-name>.azurewebsites.net/api/pizzaorderintake" -ContentType "application/json" -Body (Get-Content .\testing\pizzaorder.json -Raw)
```

- **Bypass `true`:** expect **200** after processing, roughly 10 seconds or more.
- **Bypass `false`:** expect a faster **202**, then a later SQL insert.
- Check Service Bus activity and `dbo.pizzaorders` in the participant's database
  using the returned `orderId`.
  Verify both modes for every participant before the workshop.

The busy wait blocks CPU, not nonblocking I/O. Two B3 plans separate intake from
processing; participants share capacity within each role.
See [application details](code/README.md) for limitations and local testing.

## 6. Finish safely

- Remove your temporary SQL firewall rule and apply the reviewed Terraform change.
- After the workshop, follow the [cleanup instructions](terraform/README.md#cleanup).
  Destroying the workshop deletes all participant databases and resources.
