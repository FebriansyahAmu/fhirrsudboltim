import type { Metadata } from "next";
import LoginBrandPanel from "./components/Login/LoginBrandPanel";
import LoginFooter from "./components/Login/LoginFooter";
import LoginForm from "./components/Login/LoginForm";
import LoginHeader from "./components/Login/LoginHeader";

// `absolute`: template "%s | …" di root layout tidak berlaku untuk page di
// segmen yang sama.
export const metadata: Metadata = {
  title: { absolute: "Masuk | Satu Sehat Integration" },
};

export default function Home() {
  return (
    <main className="grid min-h-svh bg-card lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <LoginBrandPanel />

      <div className="flex flex-col px-6 py-10 sm:px-10">
        {/* m-auto: terpusat vertikal & horizontal, tetap bisa digulir bila sempit. */}
        <div className="m-auto w-full max-w-sm">
          <LoginHeader />
          <LoginForm />
        </div>
        <LoginFooter />
      </div>
    </main>
  );
}
