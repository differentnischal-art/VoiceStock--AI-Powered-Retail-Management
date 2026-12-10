"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  RefreshCw,
  Save,
  Settings,
  Store,
} from "lucide-react";
import { useToast } from "../../components/shared/ToastProvider";
import { TopHeader } from "../../components/shared/TopHeader";
import { SummaryCard } from "../../components/ui/SummaryCard";
import { getHealth, getInventorySummary } from "../../lib/api";
import type { InventorySummary } from "../../lib/types";

const STORAGE_KEY = "samita_store_settings_v1";

interface StoreSettingsState {
  storeName: string;
  defaultCctvWindow: number;
  defaultReidThreshold: number;
}

const DEFAULT_SETTINGS: StoreSettingsState = {
  storeName: "Samita Liquor & General Store",
  defaultCctvWindow: 15,
  defaultReidThreshold: 0.78,
};

export default function SettingsPage() {
  const { showToast } = useToast();
  const [health, setHealth] = useState<{ status: string; service: string } | null>(null);
  const [summary, setSummary] = useState<InventorySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState<StoreSettingsState>(DEFAULT_SETTINGS);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        setPrefs({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
      }
    } catch {
      // ignore storage read errors
    }
  }, []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const [h, s] = await Promise.all([getHealth(), getInventorySummary()]);
      setHealth(h);
      setSummary(s);
    } catch {
      setHealth(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      showToast("Store preferences saved.", "success");
    } catch {
      showToast("Could not save preferences in browser storage.", "error");
    }
  };

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <TopHeader
        title="Store Settings"
        subtitle="Check system connection status and configure store display preferences."
        icon={Settings}
        iconTone="slate"
        actions={
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => void loadStatus()}
            disabled={loading}
          >
            <RefreshCw size={15} />
            {loading ? "Checking..." : "Check Connection"}
          </button>
        }
      />

      <section className="grid">
        <SummaryCard
          label="Backend API"
          value={health ? "Connected" : loading ? "Checking..." : "Offline"}
          subtext={health ? health.service : "http://127.0.0.1:8000"}
          icon={CheckCircle2}
          tone={health ? "success" : "danger"}
        />
        <SummaryCard
          label="Database Engine"
          value="SQLite"
          subtext="data/retail.db (Persistent)"
          icon={Database}
          tone="accent"
        />
        <SummaryCard
          label="Active Catalog"
          value={summary ? `${summary.total_products} Products` : "..."}
          subtext={summary ? `${summary.categories.length} categories` : undefined}
          icon={Store}
        />
      </section>

      <section className="card">
        <div className="card-title-row">
          <div>
            <h2>Shop Preferences</h2>
            <p className="muted-text">
              Saved locally in this browser without affecting your database records.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="modal-form">
          <div className="form-grid">
            <label className="form-field form-field--full">
              <span>Store Name</span>
              <input
                type="text"
                value={prefs.storeName}
                onChange={(e) =>
                  setPrefs((prev) => ({ ...prev, storeName: e.target.value }))
                }
              />
            </label>

            <label className="form-field">
              <span>Default CCTV Match Window (minutes)</span>
              <select
                className="select"
                value={prefs.defaultCctvWindow}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    defaultCctvWindow: Number(e.target.value),
                  }))
                }
              >
                <option value={5}>±5 minutes</option>
                <option value={10}>±10 minutes</option>
                <option value={15}>±15 minutes</option>
                <option value={30}>±30 minutes</option>
              </select>
            </label>

            <label className="form-field">
              <span>Default Person Re-ID Threshold</span>
              <input
                type="number"
                step="0.02"
                min="0.6"
                max="0.95"
                value={prefs.defaultReidThreshold}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    defaultReidThreshold: Number(e.target.value),
                  }))
                }
              />
            </label>
          </div>

          <div className="modal-actions">
            <button type="submit" className="btn btn--primary">
              <Save size={15} />
              Save Preferences
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
