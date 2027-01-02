// Le strategie scritte da chi gioca, uguali in tutte le pagine e con lo stesso account su tutti i dispositivi.
import { useEffect, useState } from "preact/hooks";
import { getMyRules, onMyRules, syncMyRules } from "../../data/myRules";
import type { Rule } from "../../stats/strategies";
import { useOnReturn } from "./session";

export function useMyRules(): Rule[] {
  const [v, set] = useState<Rule[]>(getMyRules);
  useEffect(() => onMyRules(() => set(getMyRules())), []);
  return v;
}

/** Una volta sola, per tutta l'app: all'avvio, quando si torna sull'app e quando torna la rete (dopo l'accesso ci pensa Login). */
export function useMyRulesSync() {
  useOnReturn(() => { void syncMyRules(); });
  useEffect(() => {
    const f = () => { void syncMyRules(); };
    f(); addEventListener("online", f);
    return () => removeEventListener("online", f);
  }, []);
}
