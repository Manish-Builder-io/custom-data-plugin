import { Input } from '@builder.io/sdk';
import { ReactNode } from 'react';

export interface BuilderRequest {
    '@type': '@builder.io/core:Request';
    request: {
      url: string;
      query?: { [key: string]: string };
      headers?: { [key: string]: string };
      method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
      body?: any;
    };
    options?: { [key: string]: any };
    bindings?: { [key: string]: string };
  }

interface OnSaveActions {
  updateSettings(partal: Record<string, any>): Promise<void>;
  addModel(model: Model): Promise<void>;
}


interface Model {
  name: string;
  hideFromUI?: boolean;
  kind: 'data' | 'page' | 'component' | 'function';
}

export type ResourceType = {
  name: string;
  id: string;
  icon?: string;
  description?: string;
  inputs?: () => Partial<Input>[];
  toUrl: (options: Record<string, any>) => string | BuilderRequest | Promise<string> | Promise<BuilderRequest>;
  canPickEntries?: boolean;
};

export type GetResourceTypes = () => Promise<ResourceType[]>;

export interface DataPluginOptions {
  id: string; // match npm package name @builder.io/plugin-shopify,
  name: string; // single word will prefix types with it, e.g Shopify
  settings: any[]; // list of setting commerce API needs to communicate, e.g storeFrontAccessToken
  ctaText: string; // what to display on the button to save settings, e.g `Connect your store`
  onSave?: (actions: OnSaveActions) => Promise<void>; // you can run any action post save here, for example importing ${capitalize(resourceName)} data, registering webhooks
  icon?: string;
  noResourceTypesFoundMessage?: string | ReactNode;
}

export type ResourceEntryType = {
  id: string;
  name: string;
  icon?: string;
  description?: string;
};

export type GetEntriesByResourceType = (
  resourceTypeId: string,
  options?: { searchText?: string; resourceEntryId?: string }
) => Promise<ResourceEntryType[]>;

export type APIOperations = {
  getResourceTypes: GetResourceTypes;
  getEntriesByResourceType?: GetEntriesByResourceType;
};
