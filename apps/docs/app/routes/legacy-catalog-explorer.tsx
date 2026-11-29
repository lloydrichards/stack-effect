import { Navigate, useLocation } from "react-router";

export default function LegacyCatalogExplorerRoute() {
  const { search, hash } = useLocation();
  return <Navigate replace to={{ pathname: "/explorer", search, hash }} />;
}
