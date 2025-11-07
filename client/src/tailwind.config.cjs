/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: "#0f4c81", // deep blue
        accent: "#06b6d4", // teal
        muted: "#6b7280",
      },
      boxShadow: {
        "card-lg": "0 10px 30px rgba(15, 76, 129, 0.12)",
        glass: "0 6px 20px rgba(2,6,23,0.08)",
      },
      borderRadius: {
        xl: "1rem",
        "2xl": "1.25rem",
      },
    },
  },
  plugins: [],
};
