export type City = 'Adana' | 'Aydın' | 'İzmir';
export type Decision = 'yes' | 'no' | 'unsure';
export type ReportStatus = 'pending' | 'approved' | 'rejected';
export type Prediction = { name: string; score: number };
export type Vote = { userId: string; decision: Decision };
export type Report = {
  id: string;
  reporterId: string;
  city: City;
  count: number;
  photos: [string, string, string];
  ai: { status: 'complete' | 'unavailable'; predictions: Prediction[] };
  status: ReportStatus;
  votes: Vote[];
  approvedCount?: number;
  illustrative?: boolean;
};
export type Partner = { id: string; ownerId: string; name: string; city: City; status: 'pending' | 'approved' };
export type Offer = { id: string; partnerId: string; name: string; lira: number; points: number; available: number };
export type DemoState = { reports: Report[]; partners: Partner[]; offers: Offer[]; pointsHalf: number; notice: string | null };
export const SELF = 'demo-self';

const scene = (kind: 'before' | 'after' | 'bin') => {
  const elements = kind === 'before'
    ? '<rect x="70" y="108" width="22" height="44" rx="4" fill="#92b1a0" transform="rotate(23 81 130)"/><path d="M140 128l32 -4 4 22 -34 2z" fill="#dbbea0"/><circle cx="220" cy="145" r="8" fill="#d6a75a"/>'
    : kind === 'bin' ? '<path d="M118 71h76l-8 86h-60z" fill="#527e66"/><path d="M110 65h92v10h-92z" fill="#274e3b"/><path d="M156 40v16m-8-8h16" stroke="#274e3b" stroke-width="5"/>' : '';
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 180"><rect width="300" height="180" fill="#eaf0e8"/><path d="M0 118L300 100v80H0z" fill="#d4dfcf"/><path d="M0 140L300 123" stroke="#c5d4c1" stroke-width="2"/>${elements}<text x="14" y="25" font-family="sans-serif" font-size="11" fill="#637b69">ÖRNEK GÖRSEL</text></svg>`)}`;
};
export const examplePhotos = (): [string, string, string] => [scene('before'), scene('after'), scene('bin')];

export function initialDemoState(): DemoState {
  return {
    reports: [{ id: 'sample-report', reporterId: 'demo-other', city: 'Adana', count: 3,
      photos: examplePhotos(),
      ai: { status: 'complete', predictions: [{ name: 'bottle', score: 0.86 }] },
      status: 'pending', votes: [], illustrative: true }],
    partners: [{ id: 'sample-partner', ownerId: 'demo-other', name: 'Örnek İşletme', city: 'İzmir', status: 'approved' }],
    offers: [{ id: 'sample-offer', partnerId: 'sample-partner', name: 'Örnek alışveriş kuponu', lira: 100, points: 1000, available: 10 }],
    pointsHalf: 0,
    notice: null,
  };
}

export type Action =
  | { type: 'submit'; report: Report }
  | { type: 'vote'; reportId: string; decision: Decision }
  | { type: 'moderate'; reportId: string; verdict: 'approved' | 'rejected'; count: number }
  | { type: 'register-partner'; partner: Partner }
  | { type: 'approve-partner'; id: string }
  | { type: 'add-offer'; offer: Offer }
  | { type: 'redeem'; offerId: string }
  | { type: 'clear-notice' };

/** Demonstration only: production must enforce these rules transactionally on the server. */
export function demoReducer(s: DemoState, a: Action): DemoState {
  switch (a.type) {
    case 'submit':
      if (s.reports.some(r => r.id === a.report.id)) return s;
      return { ...s, reports: [a.report, ...s.reports], notice: 'submitted' };
    case 'vote': {
      const r = s.reports.find(x => x.id === a.reportId);
      if (!r || r.status !== 'pending' || r.reporterId === SELF || r.votes.some(v => v.userId === SELF)) return s;
      return { ...s, reports: s.reports.map(x => x.id === r.id ? { ...x, votes: [...x.votes, { userId: SELF, decision: a.decision }] } : x), notice: 'voted' };
    }
    case 'moderate': {
      const r = s.reports.find(x => x.id === a.reportId);
      if (!r || r.status !== 'pending') return s;
      const count = a.verdict === 'approved' ? Math.max(0, Math.min(r.count, Math.floor(a.count || 0))) : 0;
      const ownPoints = r.reporterId === SELF && a.verdict === 'approved' ? count * 5 : 0;
      const correct = r.votes.some(v => v.userId === SELF && ((v.decision === 'yes' && a.verdict === 'approved') || (v.decision === 'no' && a.verdict === 'rejected')));
      return { ...s, pointsHalf: s.pointsHalf + ownPoints + (correct ? 2 : 0), reports: s.reports.map(x => x.id === r.id ? { ...x, status: a.verdict, approvedCount: count } : x), notice: 'moderated' };
    }
    case 'register-partner':
      if (s.partners.some(p => p.ownerId === SELF)) return s;
      return { ...s, partners: [...s.partners, a.partner], notice: 'partnerRegistered' };
    case 'approve-partner':
      return { ...s, partners: s.partners.map(p => p.id === a.id ? { ...p, status: 'approved' } : p), notice: 'partnerApproved' };
    case 'add-offer': {
      const partner = s.partners.find(p => p.id === a.offer.partnerId);
      if (!partner || partner.ownerId !== SELF || partner.status !== 'approved' || a.offer.points <= 0 || a.offer.lira <= 0 || a.offer.available <= 0) return s;
      return { ...s, offers: [...s.offers, a.offer], notice: 'offerAdded' };
    }
    case 'redeem': {
      const offer = s.offers.find(o => o.id === a.offerId);
      const partner = s.partners.find(p => p.id === offer?.partnerId);
      if (!offer || !partner || partner.status !== 'approved' || offer.available < 1 || s.pointsHalf < offer.points * 2) return s;
      return { ...s, pointsHalf: s.pointsHalf - offer.points * 2, offers: s.offers.map(o => o.id === offer.id ? { ...o, available: o.available - 1 } : o), notice: 'redeemed' };
    }
    case 'clear-notice': return { ...s, notice: null };
  }
}
