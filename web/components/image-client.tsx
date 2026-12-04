"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileImage, FolderPlus, Image as ImageIcon, Loader2, RefreshCw, ShieldCheck, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FindingsPanel } from "@/components/findings-panel";
import { createCaseFromInvestigation } from "@/lib/store";
import { sha256 } from "@/lib/osint";
import { exportInvestigation } from "@/lib/export";
import type { Finding, Investigation } from "@/lib/types";

function now(): string {
  return new Date().toISOString();
}

function finding(category: string, label: string, value: string, confidence: "verified" | "unverified", url: string | null = null, note?: string): Finding {
  return { source: "VEYLSINT local image analysis", category, label, value, url, confidence, fetched_at: now(), raw_ref: null, note };
}

export function ImageClient() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [findings, setFindings] = useState<Finding[]>([]);
  const [analysis, setAnalysis] = useState<Investigation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const digest = useMemo(() => findings.find((item) => item.label === "SHA-256"), [findings]);
  const gps = useMemo(() => findings.find((item) => item.category === "gps"), [findings]);

  async function analyze(file: File) {
    setBusy(true);
    setError(null);
    setFindings([]);
    setAnalysis(null);
    setFileName(file.name);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file));

    const started = Date.now();
    const createdAt = new Date(started).toISOString();
    const collected: Finding[] = [];

    try {
      collected.push(finding("identity", "filename", file.name, "verified"));
      collected.push(finding("identity", "MIME type", file.type || "unknown", "verified"));
      collected.push(finding("identity", "size", `${file.size.toLocaleString()} bytes`, "verified"));
      collected.push(finding("identity", "last modified (filesystem)", new Date(file.lastModified).toISOString(), "verified"));

      const hash = await sha256(file);
      collected.push(finding("hash", "SHA-256", hash, "verified", `https://www.virustotal.com/gui/file/${hash}`, "Computed locally. The file was not uploaded."));

      try {
        const bitmap = await createImageBitmap(file);
        collected.push(finding("identity", "dimensions", `${bitmap.width} × ${bitmap.height}px`, "verified"));
        bitmap.close();
      } catch {
        /* dimensions are optional */
      }

      try {
        const exifr = await import("exifr");
        const exif = (await exifr.parse(file, {
          gps: true,
          tiff: true,
          exif: true,
          xmp: true,
          iptc: true,
          icc: false,
          translateValues: true,
          reviveValues: true,
        })) as Record<string, unknown> | undefined;
        if (exif) {
          const push = (label: string, value: unknown, category = "exif") => {
            if (value === undefined || value === null || value === "") return;
            const rendered = value instanceof Date ? value.toISOString() : Array.isArray(value) ? value.join(", ") : String(value);
            if (rendered.length > 500) return;
            collected.push(finding(category, label, rendered, "unverified", null, "Embedded metadata can be edited; it is not proof of capture."));
          };
          push("camera make", exif.Make);
          push("camera model", exif.Model);
          push("lens", exif.LensModel);
          push("software", exif.Software);
          push("captured", exif.DateTimeOriginal || exif.CreateDate);
          push("orientation", exif.Orientation);
          push("exposure", exif.ExposureTime);
          push("aperture", exif.FNumber);
          push("ISO", exif.ISO);
          push("focal length", exif.FocalLength);
          push("artist", exif.Artist);
          push("copyright", exif.Copyright);
          if (typeof exif.latitude === "number" && typeof exif.longitude === "number") {
            const lat = exif.latitude;
            const lon = exif.longitude;
            collected.push(
              finding("gps", "GPS coordinates", `${lat.toFixed(6)}, ${lon.toFixed(6)}`, "unverified", `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=14/${lat}/${lon}`, "Embedded GPS can be stripped or forged. Never treat as a person's live location.")
            );
          }
        } else {
          collected.push(finding("exif", "EXIF", "no readable EXIF block", "unverified"));
        }
      } catch {
        collected.push(finding("exif", "EXIF", "could not be parsed", "unverified"));
      }

      const reverseLinks: Array<[string, string, string]> = [
        ["Google Lens", "https://lens.google.com/", "Open Lens and drag this image into the search box."],
        ["Yandex Images", "https://yandex.com/images/", "Open Yandex Images and use the camera/upload control."],
        ["Bing Visual Search", "https://www.bing.com/visualsearch", "Open Bing Visual Search and upload the image."],
        ["TinEye", "https://tineye.com/", "Open TinEye and upload the image to find exact copies."],
      ];
      for (const [name, url, note] of reverseLinks) {
        collected.push(finding("manual-profile", `reverse image: ${name}`, url, "unverified", url, note));
      }
      if (hash) {
        collected.push(finding("reputation", "VirusTotal file lookup", `https://www.virustotal.com/gui/file/${hash}`, "unverified", `https://www.virustotal.com/gui/file/${hash}`, "Manual reputation lookup by SHA-256. No file upload."));
        collected.push(finding("reputation", "MalwareBazaar hash lookup", `https://bazaar.abuse.ch/browse.php?search=sha256%3A${hash}`, "unverified", `https://bazaar.abuse.ch/browse.php?search=sha256%3A${hash}`, "Manual public malware-sample lookup by hash."));
      }

      setFindings(collected);
      const investigation: Investigation = {
        id: `img_${started}_${Math.random().toString(36).slice(2, 7)}`,
        query: file.name,
        type: "image",
        createdAt,
        finishedAt: new Date().toISOString(),
        durationMs: Date.now() - started,
        findings: collected,
        sources: ["image"],
        sourceRuns: [
          {
            key: "image",
            name: "Local image analysis",
            status: "ok",
            count: collected.length,
            startedAt: createdAt,
            finishedAt: new Date().toISOString(),
            durationMs: Date.now() - started,
          },
        ],
        notes: "",
        status: "complete",
        mode: "browser",
      };
      setAnalysis(investigation);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Image analysis failed.");
    } finally {
      setBusy(false);
    }
  }

  function onFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Select an image file.");
      return;
    }
    analyze(file);
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
      <header className="mb-5">
        <p className="eyebrow flex items-center gap-2"><ImageIcon className="h-3 w-3 text-accent" /> image intelligence</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">Read the file, not the upload.</h1>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
          Hash, dimensions and EXIF/GPS are computed locally. The image is never uploaded to VEYLSINT. Reverse-image
          and reputation services are manual links; you choose what to send to a third party.
        </p>
      </header>

      <section
        className={`panel relative overflow-hidden border-dashed p-6 text-center transition-colors ${dragging ? "border-accent/60 bg-accent-soft/20" : ""}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); onFiles(event.dataTransfer.files); }}
      >
        <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(event) => onFiles(event.target.files)} />
        {preview ? (
          <div className="flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt={fileName} className="max-h-[260px] max-w-full rounded border border-border object-contain" />
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="font-mono text-[10px] text-muted-foreground">{fileName}</span>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => inputRef.current?.click()}>
                <RefreshCw className="h-3.5 w-3.5" /> replace
              </Button>
              {digest && <span className="rounded border border-border/60 px-2 py-1 font-mono text-[8.5px] text-muted-foreground">{digest.value.slice(0, 24)}…</span>}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 py-8">
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-muted/30">
              {busy ? <Loader2 className="h-5 w-5 animate-spin text-accent" /> : <FileImage className="h-5 w-5 text-muted-foreground" />}
            </span>
            <p className="text-sm">Drop an image or choose a file.</p>
            <p className="text-[10.5px] text-muted-foreground">Local analysis only. The file never leaves this browser.</p>
            <Button size="sm" className="mt-1 gap-1.5" onClick={() => inputRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" /> choose image
            </Button>
          </div>
        )}
      </section>

      {error && <p className="mt-3 rounded border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {analysis && (
          <>
            <Button size="sm" className="gap-1.5" onClick={() => { const c = createCaseFromInvestigation(analysis); router.push(`/case?id=${c.id}`); }}>
              <FolderPlus className="h-3.5 w-3.5" /> save to case
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => exportInvestigation(analysis, "json")}>
              JSON
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => exportInvestigation(analysis, "html")}>
              report
            </Button>
            <span className="ml-auto flex items-center gap-1.5 font-mono text-[9.5px] text-muted-foreground">
              <ShieldCheck className="h-3 w-3 text-accent" /> local analysis · no upload
            </span>
          </>
        )}
        {gps && (
          <span className="font-mono text-[9.5px] text-muted-foreground">GPS metadata present · review before sharing</span>
        )}
      </div>

      <div className="mt-4">
        <FindingsPanel
          findings={findings}
          emptyTitle={busy ? "Reading image metadata…" : "No image analyzed."}
          emptyHint={busy ? "Hashing and parsing EXIF locally." : "Choose an image to compute its SHA-256, dimensions, EXIF fields and GPS metadata locally."}
        />
      </div>
    </div>
  );
}
