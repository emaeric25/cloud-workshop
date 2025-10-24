resource "azurerm_resource_group" "rg" {
  name     = "pizzalicious-rg"
  location = "West Europe"
}

resource "azurerm_storage_account" "storage" {
  name                     = "pizzaliciousstorage"
  resource_group_name      = azurerm_resource_group.rg.name
  location                 = azurerm_resource_group.rg.location
  account_tier             = "Standard"
  account_replication_type = "LRS"
}

resource "azurerm_service_bus_namespace" "servicebus" {
  name                = "pizzalicious-servicebus"
  location            = azurerm_resource_group.rg.location
  resource_group_name = azurerm_resource_group.rg.name
  sku                 = "Standard"
}

resource "azurerm_service_bus_queue" "queue" {
  name         = "pizzalicious-queue"
  namespace_id = azurerm_service_bus_namespace.servicebus.id
}

resource "azurerm_service_plan" "asp" {
  name                = "function-service-plan"
  resource_group_name = azurerm_resource_group.rg.name
  location            = azurerm_resource_group.rg.location
  os_type            = "Windows"
  sku_name           = "Y1"
}

resource "azurerm_windows_function_app" "function" {
  name                       = "my-function-app-123"
  resource_group_name        = azurerm_resource_group.rg.name
  location                   = azurerm_resource_group.rg.location
  storage_account_name       = azurerm_storage_account.storage.name
  storage_account_access_key = azurerm_storage_account.storage.primary_access_key
  service_plan_id           = azurerm_service_plan.asp.id

  site_config {
    application_stack {
      node_version = "~18"
    }
  }

  app_settings = {
    "SERVICEBUS_CONNECTION_STRING" = azurerm_service_bus_namespace.servicebus.default_primary_connection_string
    "FUNCTIONS_WORKER_RUNTIME"     = "node"
  }
}