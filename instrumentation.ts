import type { Instrumentation } from "next";
import { catatGalat } from "./lib/log-keamanan";

// Galat tak tertangani saat render halaman atau di route handler → satu baris
// SERVER_ERROR di log keamanan. Stack trace tetap dicatat Next.js seperti biasa;
// pesan galat sendiri tidak ikut dicatat karena bisa memuat data sensitif.
export const onRequestError: Instrumentation.onRequestError = async (_err, request, context) => {
  await catatGalat(request, context);
};
