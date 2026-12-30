import { clearUserIdentity, getRelaySockets, joinRoom, scale } from 'trystero';

/**
 * Forbindelsen til de andre spillere. Kun denne fil kender Trystero, så den kan skiftes ud med en rigtig server en dag.
 *
 * Siden ligger på GitHub Pages, som kun kan udlevere filer. Browserne finder derfor hinanden gennem gratis, offentlige relæer (Nostr),
 * og derefter sender de direkte til hinanden (WebRTC). Ingen konto, ingen nøgler og ingen regning.
 * Prisen er, at en spiller teknisk set kan finde de andres IP-adresse, og at nogle få lukkede net ikke kan være med.
 */
const APP = 'max-lindberg.github.io/skispil',
  // Så mange taler man højst direkte med. Er der flere i rummet, tæller de med, men stillingerne går kun til dem, man taler direkte med.
  DIREKTE = 16,
  KANAL = { negotiated: true, id: 77, ordered: false, maxRetransmits: 0 };

let igen = false;
export class Net {
  /** Første gang en side laver en forbindelse, står alting stille i over 100 ms, mens browseren finder sine ting frem. Det skal ske under indlæsningen og ikke midt i et hop. */
  static opvarm() {
    try {
      new RTCPeerConnection().close();
    } catch {
      // en browser uden WebRTC. Så er man alene
    }
  }
  /** ved = {kort(id, data), besked(id, data), stilling(id, lager), ny(id), vaek(id)}. */
  constructor(rum, ved) {
    this.ved = ved;
    this.L = new Map(); // id → {pc, ch}
    // Et nyt id, når man kommer tilbage på den samme side. Med det gamle kan der gå et helt minut, før de andre svarer igen
    if (igen) clearUserIdentity(APP).catch(() => {});
    igen = true;
    this.rum = joinRoom(
      {
        appId: APP,
        identity: 'none', // ingen fast id, så man kan ikke genkendes fra gang til gang
        maxReceiveBytes: 1 << 20,
        relayConfig: { redundancy: 8, warnOnRelayFailure: false }, // 8 relæer, for et par stykker er altid nede
        use: [scale({ maxDirectPeers: DIREKTE })],
      },
      rum,
    );
    this.rum.onError(() => {}); // én forbindelse, der ikke lykkes, er ikke en fejl i spillet
    this.kort = this.rum.makeAction('kort');
    this.kort.onMessage((d, { peerId }) => ved.kort(peerId, d));
    this.besked = this.rum.makeAction('besked');
    this.besked.onMessage((d, { peerId }) => ved.besked(peerId, d));
    this.rum.onPeerJoin(({ peerId }) => (this.#kanal(peerId), ved.ny(peerId)), { replay: true });
    this.rum.onPeerLeave(({ peerId }) => {
      this.L.get(peerId)?.ch.close();
      this.L.delete(peerId);
      ved.vaek(peerId);
    });
    // en forbindelse kan blive skiftet ud undervejs, eller komme til, efter at man først kendte hinanden gennem en anden
    this.ur = setInterval(() => Object.keys(this.rum.getPeers()).forEach((id) => this.#kanal(id)), 1000);
  }
  /** Stillingerne har deres egen kanal uden gensendelse: er en pakke gået tabt, er den forældet, før den kan nå frem igen. */
  #kanal(id) {
    const pc = this.rum.getPeers()[id]?.connection,
      r = this.L.get(id);
    if (!pc || (r?.pc === pc && r.ch.readyState !== 'closed') || pc.connectionState === 'closed') return;
    try {
      const ch = pc.createDataChannel('stilling', KANAL);
      ch.binaryType = 'arraybuffer';
      ch.onmessage = ({ data }) => this.ved.stilling(id, data);
      this.L.set(id, { pc, ch });
    } catch {
      // forbindelsen lukkede i det samme. Næste omgang prøver igen
    }
  }
  /** Andre i rummet lige nu. */
  get antal() {
    return Object.keys(this.rum.getPeers()).length;
  }
  /** Er der hul igennem til mindst ét relæ? Uden det kan ingen finde hinanden. */
  get online() {
    return this.antal > 0 || Object.values(getRelaySockets()).some((s) => s.readyState === 1);
  }
  /** Sender en stilling. Er linjen fyldt, springes den over i stedet for at stå i kø. */
  send(id, lager) {
    const ch = this.L.get(id)?.ch;
    if (ch?.readyState !== 'open' || ch.bufferedAmount > 4000) return false;
    try {
      ch.send(lager);
      return true;
    } catch {
      return false;
    }
  }
  /** Sender kortet, og det bliver sendt igen, til det når frem. Uden id går det til alle. */
  sendKort(d, id) {
    this.kort.send(d, id ? { target: id } : undefined).catch(() => {});
  }
  /** En linje i chatten eller mit nummer. Uden id går det til alle. */
  sendBesked(d, id) {
    this.besked.send(d, id ? { target: id } : undefined).catch(() => {});
  }
  luk() {
    clearInterval(this.ur);
    this.L.clear();
    this.rum.leave().catch(() => {});
  }
}
