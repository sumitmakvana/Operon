import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { getRolesShared } from "@/hooks/use-auth";
import { TypesPanel } from "@/components/configure/TypesPanel";
import { StatusesPanel } from "@/components/configure/StatusesPanel";
import { WorkflowPanel } from "@/components/configure/WorkflowPanel";
import { FieldsPanel } from "@/components/configure/FieldsPanel";
import { ApprovalsPanel } from "@/components/configure/ApprovalsPanel";
import { TemplatesPanel } from "@/components/configure/TemplatesPanel";
import { HealthPanel } from "@/components/configure/HealthPanel";
import { RolesPanel } from "@/components/configure/RolesPanel";
import { VersionsPanel } from "@/components/configure/VersionsPanel";
import { ImportExportPanel } from "@/components/configure/ImportExportPanel";
import {
  Sparkles, Rocket, HeartPulse, Layers, CircleDot, GitBranch, ListPlus,
  Users, BadgeCheck, LayoutTemplate, History, ArrowDownUp,
} from "lucide-react";

const NAV = [
  { group: "Overview", items: [{ value: "health", label: "Health", icon: HeartPulse }] },
  {
    group: "Work setup",
    items: [
      { value: "types", label: "Types", icon: Layers },
      { value: "statuses", label: "Statuses", icon: CircleDot },
      { value: "workflow", label: "Workflow", icon: GitBranch },
      { value: "fields", label: "Fields", icon: ListPlus },
    ],
  },
  {
    group: "People",
    items: [
      { value: "roles", label: "Roles", icon: Users },
      { value: "approvals", label: "Approvals", icon: BadgeCheck },
    ],
  },
  {
    group: "Manage",
    items: [
      { value: "templates", label: "Templates", icon: LayoutTemplate },
      { value: "versions", label: "Versions", icon: History },
      { value: "io", label: "Import / Export", icon: ArrowDownUp },
    ],
  },
] as const;

export type ConfigureTab = (typeof NAV)[number]["items"][number]["value"];

const TABS = NAV.flatMap((g) => g.items.map((i) => i.value)) as [ConfigureTab, ...ConfigureTab[]];

// Tab and type live in the URL, so reload, back and shared links land on the same view.
const searchSchema = z.object({
  tab: z.enum(TABS).optional().catch(undefined),
  type: z.string().uuid().optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/configure")({
  validateSearch: (s: Record<string, unknown>): z.infer<typeof searchSchema> => searchSchema.parse(s),
  beforeLoad: async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/login" });
    const roles = await getRolesShared(session.user.id);
    if (!roles.includes("admin")) throw redirect({ to: "/today" });
  },
  component: ConfigurePage,
});

function ConfigurePage() {
  const navigate = useNavigate();
  const { tab = "health", type } = Route.useSearch();
  const go = (next: ConfigureTab, nextType = type) =>
    navigate({ to: "/configure", search: { tab: next, type: nextType }, replace: true });
  const typeProps = { typeId: type, onTypeChange: (id: string) => go(tab, id) };

  return (
    <div className="max-w-6xl mx-auto px-3 md:px-4 py-4 space-y-4">
      <header className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Configure</h1>
          <p className="text-sm text-muted-foreground">Set up the work your team tracks. No code needed.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate({ to: "/onboarding" })}>
            <Rocket className="h-4 w-4 mr-2" />Onboarding
          </Button>
          <Button onClick={() => navigate({ to: "/configure/new" })}>
            <Sparkles className="h-4 w-4 mr-2" />New Work Type
          </Button>
        </div>
      </header>

      <Tabs value={tab} onValueChange={(v) => go(v as ConfigureTab)} className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-4 lg:items-start">
        <div className="mb-3 lg:hidden">
          <Select value={tab} onValueChange={(v) => go(v as ConfigureTab)}>
            <SelectTrigger aria-label="Configuration section"><SelectValue /></SelectTrigger>
            <SelectContent>
              {NAV.map((g) => (
                <SelectGroup key={g.group}>
                  <SelectLabel>{g.group}</SelectLabel>
                  {g.items.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Card className="hidden lg:block sticky top-4 p-2">
          <nav aria-label="Configuration sections" className="space-y-3">
            {NAV.map((g) => (
              <div key={g.group}>
                <div className="px-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{g.group}</div>
                {g.items.map((i) => (
                  <button
                    key={i.value}
                    type="button"
                    onClick={() => go(i.value)}
                    aria-current={tab === i.value ? "page" : undefined}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${
                      tab === i.value ? "bg-primary/15 text-primary font-medium" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <i.icon className="h-4 w-4" aria-hidden />
                    {i.label}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </Card>

        <div className="min-w-0 [&>[role=tabpanel]]:mt-0">
          <TabsContent value="health"><HealthPanel onNavigate={(panel, typeId) => go(panel, typeId)} /></TabsContent>
          <TabsContent value="templates"><TemplatesPanel /></TabsContent>
          <TabsContent value="types"><TypesPanel /></TabsContent>
          <TabsContent value="statuses"><StatusesPanel {...typeProps} /></TabsContent>
          <TabsContent value="workflow"><WorkflowPanel {...typeProps} /></TabsContent>
          <TabsContent value="fields"><FieldsPanel {...typeProps} /></TabsContent>
          <TabsContent value="roles"><RolesPanel /></TabsContent>
          <TabsContent value="approvals"><ApprovalsPanel {...typeProps} /></TabsContent>
          <TabsContent value="versions"><VersionsPanel /></TabsContent>
          <TabsContent value="io"><ImportExportPanel /></TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
