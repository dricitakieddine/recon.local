import type { Metadata } from "next";
import { ImageClient } from "@/components/image-client";

export const metadata: Metadata = {
  title: "Image Intelligence",
  description: "Local SHA-256, EXIF/GPS extraction and reverse-image verification links. No image upload to VEYLSINT.",
};

export default function ImagePage() {
  return <ImageClient />;
}
