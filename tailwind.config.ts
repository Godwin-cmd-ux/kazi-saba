import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: "#26374A",
          950: "#1B2836",
          900: "#26374A",
          800: "#2F4258",
          700: "#3A5069",
          600: "#4A6584",
          200: "#C9D2DD",
          100: "#E3E8EE",
        },
        orange: {
          DEFAULT: "#DC7824",
          50: "#FDF6EF",
          100: "#FBEADB",
          200: "#F6D3B0",
          500: "#E88A3D",
          600: "#DC7824",
          700: "#C2671A",
          800: "#9C5315",
        },
        canvas: "#F5F6F8",
        ink: "#253041",
        muted: "#748091",
        line: "#E5E8ED",
        success: "#198754",
        warning: "#E6A23C",
        danger: "#DC3545",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(16, 24, 40, 0.04), 0 1px 3px rgba(16, 24, 40, 0.06)",
        raised:
          "0 4px 6px -2px rgba(16, 24, 40, 0.04), 0 12px 16px -4px rgba(16, 24, 40, 0.08)",
        sidebar: "4px 0 24px rgba(16, 24, 40, 0.08)",
      },
      borderRadius: {
        card: "12px",
      },
      fontSize: {
        page: ["26px", { lineHeight: "32px", letterSpacing: "-0.02em" }],
        section: ["19px", { lineHeight: "26px", letterSpacing: "-0.01em" }],
        card: ["15px", { lineHeight: "22px" }],
        body: ["14px", { lineHeight: "21px" }],
        table: ["13.5px", { lineHeight: "20px" }],
        hint: ["12.5px", { lineHeight: "18px" }],
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "slide-in": {
          "0%": { opacity: "0", transform: "translateX(-8px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.4s ease-out both",
        "fade-in": "fade-in 0.25s ease-out both",
        "slide-in": "slide-in 0.2s ease-out both",
      },
    },
  },
  plugins: [],
};

export default config;
