// Six hues from Okabe and Ito's Color Universal Design palette.
const colors = [
  { name: "bluish green", value: "#009e73" },
  { name: "blue", value: "#0072b2" },
  { name: "orange", value: "#e69f00" },
  { name: "reddish purple", value: "#cc79a7" },
  { name: "vermilion", value: "#d55e00" },
  { name: "sky blue", value: "#56b4e9" },
] as const;

const colorAt = (index: number) => colors[index % colors.length] ?? colors[0];
export const catalogColor = (index: number) => colorAt(index).value;
export const catalogColorName = (index: number) => colorAt(index).name;
