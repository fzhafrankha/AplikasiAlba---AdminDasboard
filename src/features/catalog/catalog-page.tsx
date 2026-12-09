"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { CountriesTab } from "./countries-tab";
import { DestinationsTab } from "./destinations-tab";
import { PlacesTab } from "./places-tab";

const TABS = [
  { id: "countries", label: "Negara" },
  { id: "destinations", label: "Destinasi" },
  { id: "places", label: "Tempat wisata" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function initialTab(raw: string | null): TabId {
  return TABS.find((t) => t.id === raw)?.id ?? "countries";
}

// Initial tab and filters come from the URL (?tab=, ?country_id=, ?destination_id=); afterwards they are local state.
export function CatalogPage(): React.JSX.Element {
  const params = useSearchParams();
  const [tab, setTab] = useState<TabId>(() => initialTab(params.get("tab")));
  const countryId = params.get("country_id") ?? "";
  const destinationId = params.get("destination_id") ?? "";

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Katalog</h1>
      <div role="tablist" aria-label="Bagian katalog" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`h-8 rounded-lg border px-3 text-sm ${tab === t.id ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "countries" ? <CountriesTab /> : null}
        {tab === "destinations" ? <DestinationsTab initialCountryId={countryId} /> : null}
        {tab === "places" ? <PlacesTab initialDestinationId={destinationId} /> : null}
      </div>
    </div>
  );
}
