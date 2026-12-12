// «קישור ההרשמה» inside «ההרשמה» (SignupPanel): the class's sign-up link for מכריכה לכריכה, managed where the sign-up is
// run — by its registrars (v21: an edition's admins, and its logistics members while it is live; mayRegisterKk), the
// same three acts as «הגדרות ← קישורים» has for it: issue, replace (a new token; the old one stops at once) and revoke.
// The token is shown once, right under the line (linkParts' IssuedBox), and never again. Its expiry follows the window
// (app.link_expiry). An archived edition's link is shown, not issued or revoked (the database refuses `archived`).
// Reads port.links.list — the sign-up link's rows alone for logistics (share_links_read) — on entry and after each act.
import { useCallback, useEffect, useState } from "react";
import type { IssuedLink, ShareLink } from "../../data/links";
import { linkState } from "../../data/links";
import type { DataPort } from "../../data/port";
import type { Week } from "../../domain/types";
import { Button, Confirm, useFocusBack } from "../settings/kit";
import { currentOf, type Issued, IssuedBox, StateBadge } from "../settings/linkParts";
import { archivedEdition } from "../stages/parts";
import type { Act } from "./parts";

type Notify = (kind: "ok" | "error", text: string) => void;

const WHO = "הרשמה למכריכה לכריכה";

export function SignupLink({ week, port, busy, act, notify }: { week: Week; port: DataPort; busy: string | null; act: Act; notify: Notify }) {
  const editionId = week.edition.id;
  const [links, setLinks] = useState<{ edition: number; list: ShareLink[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [asking, setAsking] = useState<"replace" | "revoke" | null>(null);
  // «חזרה» takes the confirm (and its focus) away: the button that asked takes it back
  const focusBack = useFocusBack();

  const load = useCallback(async () => {
    try {
      setLinks({ edition: editionId, list: await port.links.list(editionId) });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [port, editionId]);
  useEffect(() => {
    setIssued(null); // a token belongs to the edition it was issued in
    void load();
  }, [load]);

  const list = links?.edition === editionId ? links.list : null;
  const link = list ? currentOf(list, "kk_signup", null) : null;
  const live = link != null && linkState(link) === "live";
  const archived = archivedEdition(week);

  const issue = async () => {
    setAsking(null);
    const box: { out?: IssuedLink } = {};
    const ok = await act("link-issue", async () => (box.out = await port.links.issue(editionId, "kk_signup")), "הקישור הונפק — מעתיקים או שולחים אותו עכשיו.");
    if (ok && box.out) setIssued({ ...box.out, scope: "kk_signup", subject: null, who: WHO });
    await load();
  };
  const revoke = async () => {
    setAsking(null);
    if (link) await act(`link-revoke-${link.id}`, () => port.links.revoke(link.id), "הקישור בוטל. הוא כבר לא נפתח.");
    setIssued(null);
    await load();
  };

  return (
    <div data-kk-signup-link className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span>קישור ההרשמה:</span>
        {failed ? (
          <>
            <span className="text-bad">לא נטען.</span>
            <Button kind="quiet" onClick={() => void load()}>
              לנסות שוב
            </Button>
          </>
        ) : list == null ? (
          <span className="text-ink-soft">טוען…</span>
        ) : (
          <>
            <StateBadge link={link} />
            {!archived &&
              !asking &&
              (live ? (
                <>
                  <Button ref={focusBack.ref("replace")} onClick={() => setAsking("replace")} busy={busy === "link-issue"} aria-label={`קישור חדש: ${WHO}`}>
                    קישור חדש
                  </Button>
                  <Button ref={focusBack.ref("revoke")} kind="danger" onClick={() => setAsking("revoke")} busy={busy === `link-revoke-${link!.id}`} aria-label={`ביטול הקישור: ${WHO}`}>
                    ביטול הקישור
                  </Button>
                </>
              ) : (
                <Button kind="primary" onClick={() => void issue()} busy={busy === "link-issue"} aria-label={`הנפקת קישור: ${WHO}`}>
                  הנפקת קישור
                </Button>
              ))}
          </>
        )}
      </div>
      {asking && (
        <Confirm
          text={
            asking === "replace" ? (
              <>
                קישור ההרשמה הקיים יפסיק לעבוד מיד, ובמקומו יונפק קישור חדש. צריך לשלוח אותו שוב לכל החניכים.
              </>
            ) : (
              <>קישור ההרשמה יפסיק לעבוד מיד.</>
            )
          }
          confirm={asking === "replace" ? "קישור חדש במקומו" : "כן, לבטל את הקישור"}
          cancel="חזרה"
          onConfirm={() => void (asking === "replace" ? issue() : revoke())}
          onCancel={() => {
            const was = asking;
            setAsking(null);
            focusBack.back(was);
          }}
        />
      )}
      {issued && <IssuedBox issued={issued} edition={week.edition} notify={notify} onClose={() => setIssued(null)} />}
    </div>
  );
}
