"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { clearStaffSessionMarker, createSupabaseBrowserClient, getStaffSession, isTransientStaffSessionError, signOutStaff, type StaffSession } from "@a1/database";
import { canAccessAdminRoute } from "@/lib/permissions";
import { StaffContext } from "./StaffContext";
import { AdminSidebar } from "./Sidebar";
import { AdminTopbar } from "./Topbar";

type VerificationState = "checking" | "verifying" | "verified" | "unavailable" | "denied";

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (["/login", "/reset-password"].includes(pathname.replace(/\/$/, ""))) {
    return <main id="admin-main" className="min-h-screen w-full">{children}</main>;
  }
  // Remount on navigation so previous-route authorization cannot flash.
  return <ProtectedShell key={pathname} pathname={pathname}>{children}</ProtectedShell>;
}

function ProtectedShell({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<StaffSession | null>(null);
  const [verification, setVerification] = useState<VerificationState>("checking");
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const sessionRef = useRef<StaffSession | null>(null);
  const loggingOut = useRef(false);
  const retryVerification = useRef<() => void>(() => {});

  useEffect(() => {
    let active = true;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const verify = async () => {
      const request = ++generation;
      setVerification(sessionRef.current ? "verifying" : "checking");
      setVerificationError(null);
      try {
        const result = await getStaffSession();
        if (!active || loggingOut.current || request !== generation) return;
        if (result.session) {
          sessionRef.current = result.session;
          setSession(result.session);
          setVerification("verified");
          return;
        }
        if (sessionRef.current && isTransientStaffSessionError(result.error)) {
          setVerification("unavailable");
          setVerificationError(result.error);
          return;
        }
        sessionRef.current = null;
        setSession(null);
        setVerification("denied");
        setVerificationError(result.error || "Please sign in again.");
      } catch {
        if (!active || request !== generation) return;
        if (sessionRef.current) {
          setVerification("unavailable");
          setVerificationError("Staff access could not be verified. Retry before continuing.");
        } else {
          setVerification("denied");
          setVerificationError("Staff access could not be verified. Please retry or sign in again.");
        }
      }
    };
    const scheduleVerification = (clearPreviousIdentity = false) => {
      if (!active || loggingOut.current) return;
      ++generation;
      if (clearPreviousIdentity) {
        sessionRef.current = null;
        setSession(null);
      }
      setVerification(sessionRef.current ? "verifying" : "checking");
      setVerificationError(null);
      clearTimeout(timer);
      // Auth methods must run outside onAuthStateChange's locked callback.
      timer = setTimeout(() => { void verify(); }, 0);
    };
    retryVerification.current = () => scheduleVerification();
    let unsubscribe = () => {};
    try {
      const client = createSupabaseBrowserClient();
      if (client) {
        const { data } = client.auth.onAuthStateChange((event, authSession) => {
          if (!active) return;
          if (event === "SIGNED_OUT") {
            ++generation;
            clearTimeout(timer);
            sessionRef.current = null;
            setSession(null);
            clearStaffSessionMarker();
            setVerification("denied");
            setVerificationError("Your staff session has ended.");
            router.replace("/login");
          } else {
            const nextUserId = authSession?.user.id;
            const identityChanged = sessionRef.current !== null
              && nextUserId !== undefined
              && sessionRef.current.userId !== nextUserId;
            scheduleVerification(identityChanged);
          }
        });
        unsubscribe = () => data.subscription.unsubscribe();
      }
    } catch { /* The verification result below reports configuration failures. */ }
    scheduleVerification();
    const onVisible = () => {
      if (document.visibilityState === "visible") scheduleVerification();
    };
    const onFocus = () => scheduleVerification();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    // RLS checks activation per request; polling also updates idle UI.
    const interval = setInterval(onVisible, 60_000);
    return () => {
      active = false;
      ++generation;
      clearTimeout(timer);
      clearInterval(interval);
      unsubscribe();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      retryVerification.current = () => {};
    };
  }, [router]);

  const logout = async () => {
    if (loggingOut.current) return;
    loggingOut.current = true;
    sessionRef.current = null;
    setSession(null);
    setVerification("denied");
    setVerificationError("Signing out…");
    try {
      await signOutStaff();
      router.replace("/login");
    } catch {
      loggingOut.current = false;
      setVerificationError("Sign-out could not be completed. Retry before leaving this shared device.");
    }
  };

  if (!session) return (
    <main id="admin-main" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50">
      <p role={verificationError ? "alert" : "status"} className="text-sm text-slate-600">{verificationError || "Verifying staff access..."}</p>
      {verificationError && <>
        <button onClick={() => retryVerification.current()} className="text-sm underline">Retry verification</button>
        <button onClick={() => void logout()} className="text-sm underline">Sign out</button>
        <Link href="/login" className="text-sm underline">Return to sign in</Link>
      </>}
    </main>
  );

  return (
    <StaffContext.Provider value={{ session, logout }}>
      <div className="relative min-h-screen">
        <div
          key={`${session.userId}:${session.role}`}
          className="flex min-h-screen bg-slate-50"
          inert={verification !== "verified"}
          aria-hidden={verification !== "verified"}
          aria-busy={verification === "verifying" || verification === "checking"}
        >
          <AdminSidebar />
          <div className="ml-64 flex flex-1 flex-col transition-all">
            <AdminTopbar />
            <main id="admin-main" className="flex-1 p-6 pt-20">
              {canAccessAdminRoute(session.role, pathname) ? children : (
                <section role="alert" className="rounded-xl border border-slate-200 bg-white p-6">
                  <h1 className="text-xl font-semibold">Access denied</h1>
                  <p className="mt-2 text-sm text-slate-600">Your staff role does not permit access to this section.</p>
                  <Link href="/dashboard" className="mt-4 inline-block text-sm underline">Return to dashboard</Link>
                </section>
              )}
            </main>
          </div>
        </div>
        {verification !== "verified" && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/25 p-6">
            <section
              role={verification === "unavailable" ? "alert" : "status"}
              aria-live="polite"
              className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xl"
            >
              <p className="text-sm text-slate-700">
                {verification === "unavailable"
                  ? verificationError ?? "Staff access could not be verified."
                  : "Verifying staff access…"}
              </p>
              {verification === "unavailable" && (
                <div className="mt-4 flex justify-center gap-4">
                  <button onClick={() => retryVerification.current()} className="text-sm font-medium underline">Retry verification</button>
                  <button onClick={() => void logout()} className="text-sm underline">Sign out</button>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </StaffContext.Provider>
  );
}
