// client/src/api.js
import axios from "axios";

const API_BASE = import.meta.env.VITE_API_URL || "https://rich-drop-server.onrender.com";

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true, // allows cookies if your server sets them
});

export default api;
