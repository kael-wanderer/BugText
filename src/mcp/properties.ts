/** The arguments of `update_properties`, and the text a note has after them. */
import type { PropertiesModule } from "../properties/loader";
import { failure, type McpFailure } from "./errors";

const MAX_NAMES = 100;

export type PropertyChanges = { set: [string, unknown][]; remove: string[] };

function allowedValue(value: unknown): boolean {
  return value === null || ["string", "number", "boolean"].includes(typeof value)
    || (Array.isArray(value) && value.every(item => typeof item === "string"));
}

export function propertyChanges(args: any, validKey: (key: string) => boolean): PropertyChanges | McpFailure {
  const invalid = (message: string) => failure("invalid_args", message);
  const { set = {}, remove = [] } = args ?? {};
  if (!set || typeof set !== "object" || Array.isArray(set)) return invalid("set must be an object of property names and values.");
  if (!Array.isArray(remove) || !remove.every(name => typeof name === "string")) return invalid("remove must be a list of property names.");
  const entries = Object.entries(set);
  const names = [...entries.map(([name]) => name), ...remove];
  if (!names.length) return invalid("Pass set, remove or both.");
  if (names.length > MAX_NAMES) return invalid(`Change at most ${MAX_NAMES} properties at a time.`);
  if (new Set(names).size !== names.length) return invalid("Name each property once.");
  if (!names.every(validKey)) return invalid("A property name is not valid.");
  if (!entries.every(([, value]) => allowedValue(value))) return invalid("A value must be text, a number, true, false, null or a list of texts.");
  return { set: entries, remove };
}

/** Every change or none: a property that cannot be changed on its own refuses them all. */
export function withProperties(text: string, changes: PropertyChanges, yaml: PropertiesModule): { ok: true; text: string } | McpFailure {
  const broken = yaml.readProperties(text);
  if (broken && !broken.ok) return failure("edit_failed", `${broken.error} (line ${broken.line}). Correct them with update_note first.`);
  const has = (name: string): boolean => {
    const read = yaml.readProperties(text);
    return !!read?.ok && Object.prototype.hasOwnProperty.call(read.props, name);
  };
  const steps = [
    ...changes.set.map(([name, value]) => ({ name, edit: () => yaml.setProperty(text, name, value) })),
    ...changes.remove.filter(has).map(name => ({ name, edit: () => yaml.removeProperty(text, name) })),
  ];
  for (const { name, edit } of steps) {
    const change = edit();
    if (!change) return failure("edit_failed", `"${name}" cannot be changed without touching the text around it, so nothing was changed. Use update_note.`);
    text = text.slice(0, change.from) + change.insert + text.slice(change.to);
  }
  return { ok: true, text };
}
