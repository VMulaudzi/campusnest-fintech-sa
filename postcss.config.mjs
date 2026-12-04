// Used by Next.js only. vite.config.ts sets an inline PostCSS config so the
// TanStack/Vite build keeps using @tailwindcss/vite and never loads this file.
export default {
  plugins: { "@tailwindcss/postcss": {} },
};
