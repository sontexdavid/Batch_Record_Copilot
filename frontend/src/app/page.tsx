"use client";

import { useState } from "react";
import BatchSidebar from "@/components/BatchSidebar";
import DashboardPane from "@/components/DashboardPane";
import SettingsModal from "@/components/SettingsModal";
import UploadModal from "@/components/UploadModal";
import { useBatches } from "@/hooks/useBatches";

export default function Page() {
  const { batches, loading, refresh } = useBatches();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  return (
    <div className="flex h-screen">
      <BatchSidebar
        batches={batches}
        loading={loading}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenUpload={() => setUploadOpen(true)}
      />
      <DashboardPane batchId={selectedId} />
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        batches={batches}
        onDataRefresh={refresh}
      />
    </div>
  );
}
