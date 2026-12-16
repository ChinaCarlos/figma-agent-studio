import { DEFAULT_WINDOW_SIZE, WINDOW_LIMITS } from "./window-size.js";
import { previewSettings } from "./preview.js";
import { z } from "zod/v3";
import { isLocale, type Locale } from "./locales.js";
import { isThemeId, type ThemeId } from "./themes.js";
import { enginePreferencesSchema } from "./engines.js";
import { outputStyleSchema } from "./generation.js";

export const windowSettingsSchema = z
  .object({
    width: z
      .number()
      .int()
      .min(WINDOW_LIMITS.minWidth)
      .max(WINDOW_LIMITS.maxWidth)
      .default(DEFAULT_WINDOW_SIZE.width),
    height: z
      .number()
      .int()
      .min(WINDOW_LIMITS.minHeight)
      .max(WINDOW_LIMITS.maxHeight)
      .default(DEFAULT_WINDOW_SIZE.height),
    mode: z.enum(["full", "mini"]).default("full"),
  })
  .strict();
export const preferencesSchema = z
  .object({
    language: z.custom<Locale>(isLocale).default("en"),
    theme: z.custom<ThemeId>(isThemeId).default("light"),
    mode: z.enum(["plan", "design"]).default("plan"),
    outputStyle: outputStyleSchema.default("visual"),
    preview: previewSettings.default({}),
    window: windowSettingsSchema.default({}),
    engines: enginePreferencesSchema.default({}),
  })
  .strict();
export type Preferences = z.infer<typeof preferencesSchema>;
export const preferencesPatchSchema = preferencesSchema
  .partial()
  .extend({
    preview: previewSettings.partial().optional(),
    window: windowSettingsSchema.partial().optional(),
    engines: enginePreferencesSchema.partial().optional(),
  })
  .strict();
export type EnginePreferencesPatch = NonNullable<
  z.infer<typeof preferencesPatchSchema>["engines"]
>;
export type PreferencesPatch = z.infer<typeof preferencesPatchSchema>;
export type SettingsSnapshot = { revision: number; preferences: Preferences };
export function mergePreferences(
  previous: Preferences,
  patch: PreferencesPatch,
): Preferences {
  return preferencesSchema.parse({
    ...previous,
    ...patch,
    preview: { ...previous.preview, ...patch.preview },
    window: { ...previous.window, ...patch.window },
    engines: {
      ...previous.engines,
      ...patch.engines,
      selections: {
        ...previous.engines.selections,
        ...patch.engines?.selections,
      },
    },
  });
}
