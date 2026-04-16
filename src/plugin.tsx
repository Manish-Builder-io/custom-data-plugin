import { DataPluginOptions, APIOperations } from "./data-plugin/utils";
import { createAdminApiClient } from "@builder.io/admin-sdk";
import { Builder } from "@builder.io/react";
import pkg from "../package.json";
import appState from "@builder.io/app-context";

const pluginId = pkg.name;

/**
 * Interface for actions available in the Builder app context.
 */
interface AppActions {
  /**
   * Triggers the settings dialog for the plugin.
   * @param pluginId - The ID of the plugin to open settings for.
   */
  triggerSettingsDialog(pluginId: string): Promise<void>;
}

/**
 * The display name for the plugin, loaded from appState if available.
 */
let displayName = "Builder.io (Headless)";

try {
  displayName =
    appState.user?.organization?.value?.settings?.plugins
      ?.get(pluginId)
      ?.get("displayName") || "Builder.io (Headless)";
} catch (e) {
  console.log("Unable to load appState settings", e);
}

/**
 * The main configuration object for the Builder.io Data Plugin.
 * Defines settings fields, icon, and display name.
 */
const pluginConfig: DataPluginOptions = {
  id: pluginId,
  name: displayName,
  icon: "https://cdn.builder.io/api/v1/image/assets%2FYJIGb4i01jvw0SRdL5Bt%2F3b5fbb631f084b0ab8cf42f038168557?width=400",
  settings: [
    {
      name: "displayName",
      type: "string",
      required: true,
      helperText: "Display name of the plugin",
    },
    {
      name: "publicKey",
      type: "string",
      required: true,
      helperText: "Public API Key of Builder.io Space",
    },
    {
      name: "privateKey",
      type: "string",
      required: true,
      helperText: "Private API Key of Builder.io Space",
    },
  ],
  ctaText: "Save Changes",
};

/**
 * Registers the data plugin with Builder.io and sets up settings, editors, and onLoad behavior.
 *
 * @param config - The plugin configuration object.
 * @param apiOperationsFromSettings - Function to generate API operations based on saved settings.
 */
const registerDataPlugin = async (
  config: DataPluginOptions,
  apiOperationsFromSettings: (
    settings: any
  ) => APIOperations | Promise<APIOperations>
) => {
  const registerEditors = async () => {
    const savedSettings = appState.user.organization.value.settings.plugins.get(
      config.id
    );
    const allSettings = {
      ...config,
      ...(await apiOperationsFromSettings(savedSettings)),
    };
    appState.registerDataPlugin(allSettings);
  };

  const onSave = config.onSave;
  config.onSave = async (actions) => {
    await actions.updateSettings({ hasConnected: true });
    if (onSave) {
      await onSave(actions);
    }
    registerEditors();
  };

  Builder.register("plugin", { ...config, isDataPlugin: true });

  Builder.register(
    "app.onLoad",
    async ({ triggerSettingsDialog }: AppActions) => {
      const pluginSettings =
        appState.user.organization.value.settings.plugins.get(config.id);
      const hasConnected = pluginSettings?.get("hasConnected");
      if (!hasConnected) {
        await triggerSettingsDialog(config.id);
      }
    }
  );

  const savedSettings = appState.user.organization.value.settings.plugins.get(
    config.id
  );
  if (!savedSettings) {
    return;
  }

  await registerEditors();
};

/**
 * Registers the Builder.io Data Plugin and provides API operations for resource types and entries.
 *
 * - getResourceTypes: Returns available content models and their filter options.
 * - getEntriesByResourceType: Fetches entries for a given model, with support for search and ID lookup.
 */
registerDataPlugin(pluginConfig, async (_settings) => {
  const publicKey = appState.user.organization.value.settings.plugins
    .get(pluginId)
    .get("publicKey");
  const privateKey = appState.user.organization.value.settings.plugins
    .get(pluginId)
    .get("privateKey");

  const adminSDK = createAdminApiClient(privateKey);
  const res = await adminSDK.query({
    models: {
      name: true,
      id: true,
      fields: true,
      everything: true,
    },
  });

  const models = (res.data?.models || []).map((model) => ({
    name: model.everything.displayName,
    id: model.name,
    fields: model.fields,
  }));

  // Extract and log all unique field names and their types
  const fieldNameTypeMap = new Map();
  models.forEach((model) => {
    model.fields.forEach((field) => {
      if (!fieldNameTypeMap.has(field.name)) {
        fieldNameTypeMap.set(field.name, new Set());
      }
      fieldNameTypeMap.get(field.name).add(field.type);
    });
  });

  return {
    /**
     * Returns the available resource types (content models) with their filterable fields and URL builder.
     */
    async getResourceTypes() {
      return models!.map((type) => {
        const dynamicInputs = (type.fields || [])
          .filter((field: any) =>
            [
              "text",
              "longText",
              "date",
              "timestamp",
              "Tags",
              "TaxonomyTags",
            ].includes(field.type)
          )
          .map((field: any) => ({
            name: field.name,
            type: "string",
          }));

        const orderByInputs = (type.fields || [])
          .filter((field: any) =>
            ["text", "longText", "date", "timestamp"].includes(field.type)
          )
          .map((field: any) => ({
            label:
              field.name.charAt(0).toUpperCase() +
              field.name.slice(1).replace(/([A-Z])/g, " $1"),
            value: `data.${field.name}`,
          }));

        // Add system fields with friendly labels
        orderByInputs.push(
          { label: "Created Date", value: "createdDate" },
          { label: "Last Updated", value: "lastUpdated" }
        );

        console.log("dynamicInputs", dynamicInputs);
        const staticInputs = [
          {
            name: "filterMode",
            type: "string",
            enum: ["Query", "GraphQL"],
            defaultValue: "Query",
            helperText: "Choose how to filter data: Entry, Query, or GraphQL",
          },
          {
            name: "query",
            type: "json",
            helperText: `Enter a Builder.io query object. Example:\n{\n  "model": "article",\n  "limit": 5,\n  "query": { "data.title": "My Article" }\n}`,
            showIf: `options.get('filterMode') === 'GraphQL'`,
          },
          {
            name: "name",
            type: "string",
            helperText: "Filter by content name",
            showIf: `options.get('filterMode') === 'Query'`,
          },
          {
            name: "orderBy",
            type: "string",
            enum: orderByInputs,
            defaultValue: "lastUpdated",
            helperText: "Order by field (e.g. priority)",
            showIf: `options.get('filterMode') === 'Query'`,
          },
          {
            name: "order",
            type: "string",
            enum: [
              { label: "Ascending", value: "ascending" },
              { label: "Descending", value: "descending" },
            ],
            defaultValue: "ascending",
            helperText: "Order type",
            showIf: `options.get('filterMode') === 'Query'`,
          },
          {
            name: "limit",
            type: "number",
            helperText: "Limit number of results",
            showIf: `options.get('filterMode') === 'Query'`,
          },
          {
            name: "dataFields",
            type: "object",
            helperText: "Filter by data fields",
            subFields: dynamicInputs,
            advanced: false,
            showIf: `options.get('filterMode') === 'Query'`,
          },
        ];
        const advancedInputs = [
          {
            name: "offset",
            type: "number",
            helperText: "Offset for pagination",
            advanced: true,
          },
          {
            name: "locale",
            type: "string",
            helperText: "Locale",
            defaultValue: "Default",
            enum: [
              { label: "Default", value: "Default" },
              { label: "English", value: "en" },
              { label: "Spanish", value: "es" },
            ],
            advanced: true,
          },
          {
            name: "omit",
            type: "string",
            helperText: "Comma-separated fields to omit",
            defaultValue: "data.blocks",
            advanced: true,
          },
          {
            name: "fields",
            type: "string",
            helperText: "Comma-separated fields to include",
            defaultValue: "data",
            advanced: true,
          },
          {
            name: "single",
            type: "boolean",
            helperText: "Return a single entry",
            advanced: true,
          },
          {
            name: "schedule",
            type: "boolean",
            helperText: "Respect scheduling (on = respect, off = list all)",
            defaultValue: true,
            advanced: true,
          },
        ];
        return {
          name: type.name,
          id: type.id,
          canPickEntries: true,
          inputs: () => [...staticInputs, ...advancedInputs],
          toUrl: (options: any) => {
            if (options.entry) {
              const entryUrl = `https://cdn.builder.io/api/v3/content/${type.id}/${options.entry}?apiKey=${publicKey}&enrich=true&includeRefs=true`;
              console.log("300: builder-data entryUrl", entryUrl);

              // const entryUrl2 = `http://localhost:3001/api/content/${type.id}/${options.entry}`;
              // console.log("301: builder-data entryUrl2", entryUrl2);
              return entryUrl;
            }
            let url = `https://cdn.builder.io/api/v3/content/${type.id}?apiKey=${publicKey}`;

            if (options.filterMode === "GraphQL" && options.query) {
              // For GraphQL mode, use the query object directly
              url += `&query=${encodeURIComponent(
                JSON.stringify(options.query)
              )}`;
            } else {
              // For Query mode, use the existing query parameters
              if (options.name)
                url += `&query.name=${encodeURIComponent(options.name)}`;
              if (options.dataFields) {
                const queryObj: any = {};
                Object.entries(options.dataFields).forEach(([key, value]) => {
                  if (
                    typeof value === "string" ||
                    typeof value === "number" ||
                    typeof value === "boolean"
                  ) {
                    if (value) {
                      // Check if this field is a TaxonomyTags type
                      const field = type.fields?.find(
                        (f: any) => f.name === key
                      );
                      if (field?.type === "TaxonomyTags") {
                        queryObj[`data.${key}.tags`] = value;
                      } else {
                        queryObj[`data.${key}`] = value;
                      }
                    }
                  }
                });

                if (Object.keys(queryObj).length > 0) {
                  console.log("Builder.io query object:", queryObj);
                  url += `&query=${encodeURIComponent(
                    JSON.stringify(queryObj)
                  )}`;
                }
              }
            }

            if (options.orderBy) {
              const selectedOption =
                orderByInputs.find((opt) => opt.value === options.orderBy) ||
                orderByInputs[0];
              url += `&sort.${encodeURIComponent(selectedOption.value)}=${
                options.order === "descending" ? -1 : 1
              }`;
            }
            if (options.limit) url += `&limit=${options.limit}`;
            if (options.offset) url += `&offset=${options.offset}`;
            if (options.locale)
              url += `&locale=${encodeURIComponent(options.locale)}`;
            if (options.omit)
              url += `&omit=${encodeURIComponent(options.omit)}`;
            if (options.fields)
              url += `&fields=${encodeURIComponent(options.fields)}`;
            if (options.single) url += `&single=true`;
            if (options.schedule === false) url += `&noSchedule=true`;

            url += `&enrich=true&includeRefs=true`;

            console.log("Builder.io final URL:", url);
            return url;
          },
        };
      });
    },
    /**
     * Fetches entries for a given resource type (model).
     *
     * @param id - The model ID to fetch entries for.
     * @param options - Optional search or entry ID lookup.
     * @returns Array of entries with name and ID.
     */
    async getEntriesByResourceType(
      id: string,
      options?: { searchText?: string; resourceEntryId?: string }
    ) {
      console.log("368: builder-data options", options);
      console.log("369: builder-data id", id);

      if (options?.resourceEntryId) {
        // Fetch specific entry by ID
        const res = await fetch(
          `https://cdn.builder.io/api/v3/content/${id}/${options.resourceEntryId}?apiKey=${publicKey}&enrich=true&includeRefs=true`
        );
        const entry = await res.json();
        const data = [
          {
            name: entry?.name || entry?.title || entry?.id,
            id: entry?.id,
          },
        ];
        console.log("378: builder-data data", data);
        return data;
      } else if (options?.searchText) {
        // Search entries by name
        const res = await fetch(
          `https://cdn.builder.io/api/v3/content/${id}?apiKey=${publicKey}&query.name=${encodeURIComponent(options.searchText)}&enrich=true&includeRefs=true`
        );
        const json = await res.json();
        const data = (json.results || []).map((entry: any) => ({
          name: entry.name || entry.title || entry.id,
          id: entry.id,
        }));
        console.log("396: builder-data data", data);
        return data;
      }

      // Return all entries for this resource type
      const res = await fetch(
        `https://cdn.builder.io/api/v3/content/${id}?apiKey=${publicKey}&enrich=true&includeRefs=true`
      );
      const json = await res.json();
      const data = (json.results || []).map((entry: any) => ({
        name: entry.name || entry.title || entry.id,
        id: entry.id,
      }));
      console.log("414: builder-data data", data);
      return data;
    },
  };
});
