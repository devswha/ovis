import { useEffect, useRef, useState, type ReactElement } from "react";
// The legacy build: the standard one needs Uint8Array.prototype.toHex and other built-ins Safari 16.4 lacks.
import { getDocument, PDFWorker, TextLayer, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

import { useT } from "../lib/i18n.ts";
import { getTransport } from "../lib/transport.ts";
import { relayResourceBlob, RelayResourceTooLargeError } from "../lib/relay/resources.ts";
import { ExternalLink } from "../lib/externalLink.ts";
import { pageLinks, type PdfLink } from "../lib/pdfLinks.ts";
import { PDFJS_WASM_DIR } from "../../shared/pdfjs-assets.ts";

/**
 * Decoders for JBIG2, CCITT and JPEG 2000 images (scanned pages), copied into the build by vite.config.ts
 * (`pdfAssets`). The worker loads them itself, from the app's own origin.
 */
const WASM_URL = new URL(`${import.meta.env.BASE_URL}${PDFJS_WASM_DIR}/`, location.href).href;

/**
 * A worker of the document's own, started from the bundled legacy worker. The worker has no window, so
 * `pdfWorker.ts` gives it the built-ins Safari 16.4 lacks before pdf.js loads. One per document: a worker
 * shared across documents is refused while the previous document is still being destroyed.
 *
 * Handed over only once it says it is ready: pdf.js trusts a port it is given to be listening already, and
 * a message sent while the module worker is still loading can be lost, leaving the document open forever.
 */
async function startWorker(signal: AbortSignal): Promise<PDFWorker> {
  const port = new Worker(new URL("../lib/pdfWorker.ts", import.meta.url), { type: "module" });
  try {
    await new Promise<void>((resolve, reject) => {
      const ready = (event: MessageEvent): void => {
        if ((event.data as { action?: unknown } | null)?.action !== "ready") return;
        port.removeEventListener("message", ready);
        resolve();
      };
      port.addEventListener("message", ready);
      port.addEventListener("error", () => reject(new Error("the PDF worker did not start")), { once: true });
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  } catch (error) {
    port.terminate();
    throw error;
  }
  return new PDFWorker({ port: port as never });
}

interface PageShape {
  /** height over width */
  readonly ratio: number;
}

type Load =
  | { readonly state: "loading" }
  | { readonly state: "ready"; readonly doc: PDFDocumentProxy; readonly pages: readonly PageShape[] }
  | { readonly state: "failed"; readonly tooLarge: boolean };

/**
 * Every page of a PDF, drawn by pdf.js in one scrolling column. The browser's own viewer is not
 * used: in an iframe, iOS Safari and WebKit views draw only the first page, with no way to scroll
 * to the next. The file is read through the transport, so the same view serves a relay PC.
 */
export default function PdfView({ src, title }: { src: string; title: string }): ReactElement {
  const t = useT();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const pageNodes = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const abort = new AbortController();
    let task: ReturnType<typeof getDocument> | null = null;
    let worker: PDFWorker | null = null;
    setLoad({ state: "loading" });
    void (async () => {
      try {
        const response = await getTransport().fetch(src, { signal: abort.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        // a relay PC's file crosses the relay's session whole, so it keeps the relay's size limit
        const body = getTransport().kind === "relay" ? await relayResourceBlob(response) : await response.blob();
        const data = new Uint8Array(await body.arrayBuffer());
        if (abort.signal.aborted) return;
        worker = await startWorker(abort.signal);
        if (abort.signal.aborted) return;
        task = getDocument({ data, worker, wasmUrl: WASM_URL });
        const doc = await task.promise;
        const pages: PageShape[] = [];
        for (let number = 1; number <= doc.numPages; number++) {
          const viewport = (await doc.getPage(number)).getViewport({ scale: 1 });
          pages.push({ ratio: viewport.height / viewport.width });
        }
        if (!abort.signal.aborted) setLoad({ state: "ready", doc, pages });
      } catch (error) {
        if (!abort.signal.aborted) setLoad({ state: "failed", tooLarge: error instanceof RelayResourceTooLargeError });
      }
    })();
    return () => {
      abort.abort();
      const ending = task;
      const owned = worker;
      void (ending ? ending.destroy() : Promise.resolve()).finally(() => owned?.destroy());
    };
  }, [src]);

  if (load.state === "loading") return <p className="file-viewer-note">{t("Opening…")}</p>;
  if (load.state === "failed") return <p className="file-viewer-note" role="alert">
    {load.tooLarge ? t("Too large to open on the phone - download on the PC") : t("The file could not be opened.")}
  </p>;
  const goTo = (page: number): void => pageNodes.current[page]?.scrollIntoView({ block: "start" });
  return <div className="file-viewer-pdf" role="document" aria-label={title}>
    {load.pages.map((shape, index) => <PdfPage key={index} doc={load.doc} number={index + 1} shape={shape}
      label={t("Page {page} of {pages}", { page: index + 1, pages: load.pages.length })}
      node={(node) => { pageNodes.current[index] = node; }} onGoTo={goTo} />)}
  </div>;
}

function PdfPage({ doc, number, shape, label, node, onGoTo }: {
  doc: PDFDocumentProxy;
  number: number;
  shape: PageShape;
  label: string;
  node: (node: HTMLDivElement | null) => void;
  onGoTo: (page: number) => void;
}): ReactElement {
  const box = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const text = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState(false);
  const [links, setLinks] = useState<readonly PdfLink[]>([]);
  const t = useT();

  // Only pages near the screen hold a drawn canvas: a long PDF drawn whole would exhaust a phone's memory.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const seen = new IntersectionObserver(([entry]) => setNear(entry?.isIntersecting ?? false), { rootMargin: "100% 0px" });
    const sized = new ResizeObserver(([entry]) => setWidth(Math.round(entry?.contentRect.width ?? 0)));
    seen.observe(element);
    sized.observe(element);
    return () => { seen.disconnect(); sized.disconnect(); };
  }, []);

  useEffect(() => {
    const target = canvas.current;
    const layer = text.current;
    if (!near || width === 0 || !target || !layer) return;
    let live = true;
    let page: PDFPageProxy | null = null;
    let render: ReturnType<PDFPageProxy["render"]> | null = null;
    let words: TextLayer | null = null;
    void (async () => {
      page = await doc.getPage(number);
      if (!live) return;
      const scale = width / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale: scale * (globalThis.devicePixelRatio || 1) });
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      render = page.render({ canvas: target, viewport });
      // The page's words as transparent text over the canvas: what selection, copy and screen readers read.
      layer.style.setProperty("--total-scale-factor", String(scale));
      words = new TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport: page.getViewport({ scale }) });
      const [, , found] = await Promise.all([render.promise, words.render(), pageLinks(doc, page)]).catch(() => [null, null, null]);
      if (live && found) setLinks(found);
    })();
    return () => {
      live = false;
      render?.cancel();
      words?.cancel();
      layer.replaceChildren();
      target.width = 0;
      target.height = 0;
      // the page's decoded images stay cached on its proxy until cleaned up; a cancelled render is let finish first
      void (render?.promise ?? Promise.resolve()).catch(() => {}).finally(() => page?.cleanup());
    };
  }, [doc, number, near, width]);

  return <div ref={(element) => { box.current = element; node(element); }} className="file-viewer-pdf-page"
    style={{ aspectRatio: `1 / ${shape.ratio}` }} aria-label={label} role="group">
    <canvas ref={canvas} aria-hidden="true" />
    <div ref={text} className="textLayer" />
    {width > 0 && links.map((link, index) => {
      const style = { left: link.left * width, top: link.top * width, width: link.width * width, height: link.height * width };
      const target = link.target;
      return "url" in target
        ? <ExternalLink key={index} kind="link" href={target.url} className="file-viewer-pdf-link" style={style} aria-label={target.url} />
        : <button key={index} type="button" className="file-viewer-pdf-link" style={style}
          aria-label={t("Go to page {page}", { page: target.page + 1 })} onClick={() => onGoTo(target.page)} />;
    })}
  </div>;
}
