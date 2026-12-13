"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  FileText,
  Landmark,
  UploadCloud,
} from "lucide-react";
import { type FormEvent, useState } from "react";

type AnnualActivity = "small" | "medium" | "large";
type StartingFocus = "ledger" | "events" | "handover";

export function OnboardingPage({ title, description }: { title: string; description: string }) {
  const lowerTitle = title.toLowerCase();
  const isStatus = lowerTitle.includes("approved") || lowerTitle.includes("review");
  const [step, setStep] = useState(0);
  const [complete, setComplete] = useState(false);
  const [clubName, setClubName] = useState("");
  const [institution, setInstitution] = useState("");
  const [city, setCity] = useState("");
  const [expectedAnnualActivity, setExpectedAnnualActivity] = useState<AnnualActivity>("medium");
  const [startingFocus, setStartingFocus] = useState<StartingFocus>("ledger");
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const steps = ["Organization", "Treasury profile", "Review"];
  const statusLabel = lowerTitle.includes("approved") ? "Workspace ready" : "Under review";
  const statusDetail = lowerTitle.includes("approved")
    ? "Your organization is ready for its first transaction."
    : "Our verification team will respond within one business day.";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step < steps.length - 1) {
      setStep((current) => current + 1);
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrfPayload = (await csrfResponse.json().catch(() => null)) as {
        data?: { token?: string };
        error?: { message?: string };
      } | null;
      if (!csrfResponse.ok || !csrfPayload?.data?.token) {
        throw new Error(
          csrfPayload?.error?.message ?? "Sign in before registering an organization.",
        );
      }
      const response = await fetch("/api/organizations", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": csrfPayload.data.token },
        body: JSON.stringify({
          name: clubName,
          institution,
          city,
          expectedAnnualActivity,
          startingFocus,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!response.ok)
        throw new Error(
          payload?.error?.message ?? "Organization registration could not be submitted.",
        );
      setComplete(true);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Organization registration could not be submitted.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const progressText = complete ? "Submitted" : `Step ${step + 1} of ${steps.length}`;

  return (
    <main className="onboarding-shell">
      <header className="onboarding-header">
        <Link className="landing-brand" href="/landing/features">
          <span>F</span>FLOW
        </Link>
        <span>
          Already registered? <Link href="/login">Sign in</Link>
        </span>
      </header>
      <div className="onboarding-layout">
        <aside className="onboarding-aside">
          <p className="landing-kicker">Workspace setup</p>
          <h1>{isStatus ? statusLabel : "Build the foundation for a better handover."}</h1>
          <p>{description}</p>
          <div className="onboarding-benefits">
            <span>
              <Landmark size={15} />
              Verified organization profile
            </span>
            <span>
              <ClipboardCheck size={15} />
              Policy-aware treasury controls
            </span>
            <span>
              <FileText size={15} />A clean record for your successor
            </span>
          </div>
        </aside>
        <section className="onboarding-card">
          {isStatus ? (
            <>
              <div className="onboarding-status-icon">
                <Check size={24} />
              </div>
              <p className="landing-kicker">{statusLabel}</p>
              <h2>{title}</h2>
              <p>{description}</p>
              <div className="onboarding-status-track">
                <div className="onboarding-status-line">
                  <span className="done">
                    <Check size={12} />
                  </span>
                  <span className="done">
                    <Check size={12} />
                  </span>
                  <span className={lowerTitle.includes("approved") ? "done" : "current"}>
                    {lowerTitle.includes("approved") ? <Check size={12} /> : "3"}
                  </span>
                </div>
                <div>
                  <strong>Submitted</strong>
                  <small>Organization details received</small>
                </div>
                <div>
                  <strong>Verification</strong>
                  <small>{statusDetail}</small>
                </div>
                <div>
                  <strong>{lowerTitle.includes("approved") ? "Activated" : "Next step"}</strong>
                  <small>
                    {lowerTitle.includes("approved")
                      ? "Open your workspace to begin"
                      : "We will email your decision"}
                  </small>
                </div>
              </div>
              <Link
                className="button primary onboarding-continue"
                href={lowerTitle.includes("approved") ? "/dashboard" : "/landing/support"}
              >
                {lowerTitle.includes("approved") ? "Open workspace" : "Contact support"}{" "}
                <ArrowRight size={14} />
              </Link>
            </>
          ) : (
            <>
              <div className="onboarding-card-top">
                <div>
                  <p className="landing-kicker">Register your club</p>
                  <h2>{complete ? "Application submitted" : title}</h2>
                </div>
                <span>{progressText}</span>
              </div>
              {complete ? (
                <div className="onboarding-complete">
                  <div>
                    <Check size={20} />
                  </div>
                  <h3>Thanks, {clubName}.</h3>
                  <p>
                    Your organization request has been recorded. We will use <strong>{city}</strong>{" "}
                    to route verification to the right support team.
                  </p>
                  <Link className="button primary" href="/onboarding/pending-review">
                    View application status <ArrowRight size={14} />
                  </Link>
                </div>
              ) : (
                <>
                  <div className="onboarding-stepper">
                    {steps.map((item, index) => (
                      <span
                        className={index === step ? "active" : index < step ? "done" : ""}
                        key={item}
                      >
                        <i>{index < step ? <Check size={11} /> : index + 1}</i>
                        {item}
                      </span>
                    ))}
                  </div>
                  <form className="onboarding-form" onSubmit={submit}>
                    {step === 0 ? (
                      <>
                        <label>
                          Club or organization name
                          <input
                            required
                            value={clubName}
                            onChange={(event) => setClubName(event.target.value)}
                            placeholder="Enactus Delhi"
                          />
                        </label>
                        <label>
                          Institution
                          <input
                            required
                            value={institution}
                            onChange={(event) => setInstitution(event.target.value)}
                            placeholder="Delhi Technological University"
                          />
                        </label>
                        <label>
                          Primary city
                          <input
                            required
                            value={city}
                            onChange={(event) => setCity(event.target.value)}
                            placeholder="New Delhi"
                          />
                        </label>
                      </>
                    ) : step === 1 ? (
                      <>
                        <label>
                          Expected annual activity
                          <select
                            value={expectedAnnualActivity}
                            onChange={(event) =>
                              setExpectedAnnualActivity(event.target.value as AnnualActivity)
                            }
                          >
                            <option value="small">Under ₹2 lakh</option>
                            <option value="medium">₹2–10 lakh</option>
                            <option value="large">Above ₹10 lakh</option>
                          </select>
                        </label>
                        <label>
                          What are you setting up first?
                          <select
                            value={startingFocus}
                            onChange={(event) =>
                              setStartingFocus(event.target.value as StartingFocus)
                            }
                          >
                            <option value="ledger">Treasury and ledger</option>
                            <option value="events">Events and sponsorships</option>
                            <option value="handover">Leadership handover</option>
                          </select>
                        </label>
                        <div className="onboarding-upload">
                          <UploadCloud size={18} />
                          <span>
                            <strong>Verification documents</strong>
                            <small>
                              You can attach registration evidence after the workspace is approved.
                            </small>
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="onboarding-review">
                        <div>
                          <span>Organization</span>
                          <strong>{clubName}</strong>
                        </div>
                        <div>
                          <span>Institution</span>
                          <strong>{institution}</strong>
                        </div>
                        <div>
                          <span>Location</span>
                          <strong>{city}</strong>
                        </div>
                        <div>
                          <span>Access model</span>
                          <strong>Verified workspace with role-based controls</strong>
                        </div>
                      </div>
                    )}
                    {message ? (
                      <p className="form-note" role="alert">
                        {message}
                      </p>
                    ) : null}
                    <div className="onboarding-form-actions">
                      {step > 0 ? (
                        <button
                          className="button"
                          type="button"
                          disabled={submitting}
                          onClick={() => setStep((current) => current - 1)}
                        >
                          <ArrowLeft size={14} /> Back
                        </button>
                      ) : (
                        <span>Review your details before submitting.</span>
                      )}
                      <button className="button primary" type="submit" disabled={submitting}>
                        {step === steps.length - 1
                          ? submitting
                            ? "Submitting…"
                            : "Submit for review"
                          : "Continue"}{" "}
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </form>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
