import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: "#123B2A",
          50: "#EEF5F1",
          100: "#D7E8DF",
          200: "#AFCFC0",
          300: "#7EB29B",
          400: "#4D8E73",
          500: "#2C6D53",
          600: "#1D513C",
          700: "#123B2A",
          800: "#0D2B1F",
          900: "#081C14",
        },
        limebrand: {
          DEFAULT: "#D6F36A",
          50: "#F8FDE8",
          100: "#F0FAC9",
          200: "#E4F79B",
          300: "#D6F36A",
          400: "#BFE43C",
          500: "#9CC41A",
          600: "#789B10",
        },
        cream: {
          DEFAULT: "#F8F8F4",
          50: "#FCFCFA",
          100: "#F8F8F4",
          200: "#EFEFE7",
          300: "#E2E2D6",
        },
        charcoal: {
          DEFAULT: "#202820",
          50: "#F3F4F3",
          100: "#E2E5E2",
          200: "#C5CBC5",
          300: "#9EA79E",
          400: "#748074",
          500: "#546054",
          600: "#3E483E",
          700: "#2D362D",
          800: "#202820",
          900: "#141A14",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        heading: ["var(--font-manrope)", "system-ui", "sans-serif"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        card: "0 1px 2px rgba(18, 59, 42, 0.04), 0 4px 16px rgba(18, 59, 42, 0.05)",
        elevated: "0 8px 30px rgba(18, 59, 42, 0.10)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
