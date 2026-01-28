import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
// Vite-friendly way to load the worker (handled by bundler at build time)
import pdfWorker from "pdfjs-dist/build/pdf.worker.mjs?url";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
GlobalWorkerOptions.workerSrc = pdfWorker as any;

export const extractTextFromPdf = async (file: File): Promise<string> => {
  const arrayBuffer = await file.arrayBuffer();

  const loadingTask = getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  let fullText = "";

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();

    const pageText = content.items
      .map((item: any) => ("str" in item ? item.str : ""))
      .join(" ");

    fullText += pageText + "\n\n";
  }

  return fullText.trim();
};

