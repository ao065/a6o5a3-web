import type { Visibility } from "./validation";

export type ImageView = {
  publicId: string;
  url: string;
  width: number;
  height: number;
  alt: string | null;
};

/** Serialized post passed from load() to pages. Dates are server-formatted strings. */
export type PostView = {
  publicId: string;
  body: string;
  visibility: Visibility;
  createdAt: string;
  createdAtIso: string;
  deletedAt: string | null;
  images: ImageView[];
};
