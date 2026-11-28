import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type DatasetId = "2025" | "2027";
const Ctx = createContext<{ dataset: DatasetId; setDataset: (d: DatasetId) => void }>({
  dataset: "2025",
  setDataset: () => {},
});

export function DatasetProvider({ children }: { children: ReactNode }) {
  const [dataset, setDatasetState] = useState<DatasetId>("2025");
  useEffect(() => {
    const v = localStorage.getItem("zenith.dataset");
    if (v === "2025" || v === "2027") setDatasetState(v);
  }, []);
  const setDataset = (d: DatasetId) => {
    setDatasetState(d);
    localStorage.setItem("zenith.dataset", d);
  };
  return <Ctx.Provider value={{ dataset, setDataset }}>{children}</Ctx.Provider>;
}

export const useDataset = () => useContext(Ctx);
