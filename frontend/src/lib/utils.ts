export { cn } from "cn";

export const getNewId = (prefix: string) => {
  return `${prefix}_${crypto.randomUUID()}`;
};
