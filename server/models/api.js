import axios from "axios";

export const api = axios.create({
  baseURL: "http://localhost:3001",
});

// Because your server mounts review routes at "/", we keep prefix empty.
// If you later mount at "/products", set API_PREFIX = "products".
export const API_PREFIX = ""; // "" or "products"

export const reviewPath = (id, suffix = "") =>
  `/${API_PREFIX ? API_PREFIX + "/" : ""}${id}/reviews${suffix}`;
