# We strongly recommend using the required_providers block to set the
# Azure Provider source and version being used
terraform {
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "4.20.0"
    }
  }
  backend "azurerm" {
    resource_group_name  = "rg-gisapi-dev-euwe-001"
    storage_account_name = "stgisapitfdeveuwe001"
    container_name       = "tfstate"
    key                  = "rg-gisapi-dev-euwe-001.tfstate"
  }
}

# Configure the Microsoft Azure Provider
provider "azurerm" {
  subscription_id = var.subscriptionId
  storage_use_azuread        = true
  resource_provider_registrations = "none"
  features {

  }
}