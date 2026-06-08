/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        surface: "hsl(var(--surface) / <alpha-value>)",
        card: "hsl(var(--card) / <alpha-value>)",
        border: "hsl(var(--border) / <alpha-value>)",
        primary: "hsl(var(--text-primary) / <alpha-value>)",
        muted: "hsl(var(--text-muted) / <alpha-value>)",
        accent: "hsl(var(--accent) / <alpha-value>)",
        danger: "hsl(var(--danger) / <alpha-value>)",
        success: "hsl(var(--success) / <alpha-value>)",
        warning: "hsl(var(--warning) / <alpha-value>)",
      },
      fontSize: {
        label: ["11px", { lineHeight: "1.25", letterSpacing: "0.04em" }],
        body: ["14px", { lineHeight: "1.35" }],
        heading: ["16px", { lineHeight: "1.3" }],
        title: ["20px", { lineHeight: "1.25" }],
      },
      borderRadius: {
        xl: "var(--radius-xl)",
        "2xl": "var(--radius-2xl)",
      },
      boxShadow: {
        soft: "var(--shadow-soft)",
      },
      spacing: {
        nav: "var(--app-nav-width)",
        topbar: "var(--app-topbar-height)",
      },
    },
  },
  plugins: [],
};
