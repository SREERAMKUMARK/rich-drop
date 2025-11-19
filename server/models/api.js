import axios from "axios";

// Use Render server itself as API base
const API_BASE =
  process.env.API_BASE ||
  process.env.SERVER_URL ||
  "https://rich-drop-server.onrender.com"; // fallback

export const api = axios.create({
  baseURL: API_BASE,
});

// If your reviews are mounted at /:id/reviews
export const API_PREFIX = ""; 

export const reviewPath = (id, suffix = "") =>
  `/${API_PREFIX ? API_PREFIX + "/" : ""}${id}/reviews${suffix}`;
