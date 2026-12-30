import { useEffect } from "react";
import { useStudio } from "./store/studio";
import { Welcome } from "./components/Welcome";
import { Workspace } from "./components/Workspace";
import { Toaster } from "./components/Toaster";

export default function App() {
  const project = useStudio((s) => s.project);
  const locale = useStudio((s) => s.locale);

  useEffect(() => {
    document.documentElement.lang = locale === "fa" ? "fa" : "en";
    document.documentElement.dir = locale === "fa" ? "rtl" : "ltr";
  }, [locale]);

  return (
    <>
      {project ? <Workspace /> : <Welcome />}
      <Toaster />
    </>
  );
}
