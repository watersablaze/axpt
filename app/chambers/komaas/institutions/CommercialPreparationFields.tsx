export function CommercialPreparationFields({ name }: { name?: string }) {
  return <>
      <label>Canonical institution name <input name="name" defaultValue={name} maxLength={200} required /></label>
      <label>Jurisdiction <input name="jurisdiction" maxLength={120} required /></label>
      <label>Introduction context <textarea name="context" maxLength={3000} required /></label>
      <label>Representative name (optional) <input name="representativeName" maxLength={160} /></label>
      <label>Representative capacity (optional) <input name="representativeCapacity" maxLength={160} /></label>
  </>;
}
