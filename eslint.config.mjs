import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";
const cfg = [
  ...next,
  ...ts,
  { ignores: [".next/**", "public/**", "next-env.d.ts"] },
  {
    rules: {
      "@next/next/no-img-element": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
];
export default cfg;
