import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { changeTheme } from "@/lib/theme-sync";
import { SettingsNav } from "@/components/SettingsNav";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  contrast,
  DARK_THEMES,
  LIGHT_THEMES,
  THEME_LABELS,
  THEME_MODES,
  useThemePrefs,
  type ThemeId,
  type ThemeMode,
} from "@/lib/theme";

export const Route = createFileRoute("/_authenticated/settings/appearance")({
  component: AppearancePage,
});

/** A small sample drawn in the theme's own colours: data-theme re-scopes the tokens to this element. */
function Swatch({ theme }: { theme: ThemeId }) {
  return (
    <span
      aria-hidden
      data-theme={theme}
      className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-input bg-background px-1.5 text-xs font-medium text-foreground"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-primary" />
      Aa
    </span>
  );
}

/** Shows whichever theme the system setting selects right now. */
function SystemSwatch() {
  const { light, dark } = useThemePrefs();
  return (
    <>
      <span className="hidden [@media(prefers-color-scheme:dark)]:inline-flex">
        <Swatch theme={dark} />
      </span>
      <span className="inline-flex [@media(prefers-color-scheme:dark)]:hidden">
        <Swatch theme={light} />
      </span>
    </>
  );
}

function ThemeOption({ value }: { value: ThemeMode }) {
  return (
    <span className="flex items-center gap-2">
      {value === "system" ? <SystemSwatch /> : <Swatch theme={value} />}
      <span className="text-[13px] font-medium">{THEME_LABELS[value]}</span>
    </span>
  );
}

function ThemeSelect<T extends ThemeMode>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger aria-label={label} className="w-auto shrink-0 gap-2 px-1.5 pr-2.5">
        <SelectValue>
          <ThemeOption value={value} />
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((option) => (
          <SelectItem
            key={option}
            value={option}
            textValue={THEME_LABELS[option]}
            className="cursor-pointer rounded-md"
          >
            <ThemeOption value={option} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ColorInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-md border border-border bg-secondary/60 px-2 focus-within:ring-1 focus-within:ring-ring">
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0 outline-none"
      />
      <span className="text-xs uppercase tabular-nums text-muted-foreground">{value}</span>
    </label>
  );
}

function Row({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <div className="text-sm font-medium">{title}</div>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

function AppearancePage() {
  const { mode, light, dark, custom } = useThemePrefs();
  return (
    <div className="max-w-xl mx-auto px-3 md:px-4 py-4 space-y-4">
      <h1 className="text-[15px] font-medium">Appearance</h1>
      <SettingsNav />
      <Card className="divide-y divide-border px-4 shadow-none">
        <Row title="Interface theme" description="Select or customize your interface color scheme">
          <ThemeSelect
            label="Interface theme"
            value={mode}
            options={THEME_MODES}
            onChange={(next) => changeTheme({ mode: next })}
          />
        </Row>
        {mode === "system" && (
          <>
            <Row title="Light" description="Theme to use for light system appearance">
              <ThemeSelect
                label="Light theme"
                value={light}
                options={LIGHT_THEMES}
                onChange={(next) => changeTheme({ light: next })}
              />
            </Row>
            <Row title="Dark" description="Theme to use for dark system appearance">
              <ThemeSelect
                label="Dark theme"
                value={dark}
                options={DARK_THEMES}
                onChange={(next) => changeTheme({ dark: next })}
              />
            </Row>
          </>
        )}
        {mode === "custom" && (
          <>
            <Row title="Background" description="Panels, borders and text adjust to match">
              <ColorInput
                label="Background color"
                value={custom.base}
                onChange={(base) => changeTheme({ custom: { ...custom, base } })}
              />
            </Row>
            <Row title="Accent" description="Main buttons, selected tabs and focus outlines">
              <ColorInput
                label="Accent color"
                value={custom.accent}
                onChange={(accent) => changeTheme({ custom: { ...custom, accent } })}
              />
            </Row>
            {contrast(custom.base, custom.accent) < 3 && (
              <p role="status" className="py-3 text-xs text-status-hold">
                These two colors are close together, so buttons may be hard to see.
              </p>
            )}
          </>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">
        Saved to your account, so it follows you to other browsers and devices.
      </p>
    </div>
  );
}
