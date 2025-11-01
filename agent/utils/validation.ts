/**
 * Type-safe schema validation for tool calls
 */

export type ToolSchema = {
  type: "object";
  properties: Record<string, { type: string; description?: string; enum?: string[] }>;
  required?: string[];
};

export type ValidatedArgs<T extends ToolSchema> = {
  [K in keyof T["properties"]]: T["properties"][K]["type"] extends "string"
    ? string
    : T["properties"][K]["type"] extends "number"
    ? number
    : T["properties"][K]["type"] extends "boolean"
    ? boolean
    : unknown;
};

/**
 * Validate tool arguments against schema
 */
export function validateToolArgs<T extends ToolSchema>(
  schema: T,
  args: unknown
): ValidatedArgs<T> {
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    throw new Error(`Expected object, got ${typeof args}`);
  }

  const obj = args as Record<string, unknown>;
  const validated: Record<string, unknown> = {};

  // Validate required fields
  if (schema.required) {
    for (const field of schema.required) {
      if (!(field in obj)) {
        throw new Error(`Missing required field: ${field}`);
      }
    }
  }

  // Validate and coerce types
  for (const [field, fieldSchema] of Object.entries(schema.properties)) {
    const value = obj[field];

    if (value === undefined) {
      // Optional field
      continue;
    }

    // Type validation
    switch (fieldSchema.type) {
      case "string":
        if (typeof value !== "string") {
          throw new Error(`Field ${field} must be a string, got ${typeof value}`);
        }
        validated[field] = value;
        break;

      case "number":
        if (typeof value !== "number") {
          throw new Error(`Field ${field} must be a number, got ${typeof value}`);
        }
        validated[field] = value;
        break;

      case "boolean":
        if (typeof value !== "boolean") {
          throw new Error(`Field ${field} must be a boolean, got ${typeof value}`);
        }
        validated[field] = value;
        break;

      case "object":
        if (typeof value !== "object" || value === null || Array.isArray(value)) {
          throw new Error(`Field ${field} must be an object`);
        }
        validated[field] = value;
        break;

      default:
        validated[field] = value;
    }

    // Enum validation
    if (fieldSchema.enum && !fieldSchema.enum.includes(String(value))) {
      throw new Error(`Field ${field} must be one of: ${fieldSchema.enum.join(", ")}`);
    }
  }

  return validated as ValidatedArgs<T>;
}

