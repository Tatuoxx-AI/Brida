import type { Locale } from "./locales";

// Textos do cartão no telemóvel (/cartao) e dos avisos que ele recebe.
type Texts = {
  title: string;
  /** página do QR do salão */
  intro: string;
  ask: string;
  /** mensagem já escrita no WhatsApp — o WAHost reconhece-a nas 5 línguas */
  askMessage: string;
  askNote: string;
  invalid: string;
  hello: (name: string) => string;
  ready: (reward: string) => string;
  missing: (n: number, reward: string) => string;
  install: string;
  installWhy: string;
  installButton: string;
  iosSteps: [string, string, string];
  iosOther: string;
  androidSteps: [string, string];
  alerts: string;
  alertsWhy: string;
  alertsOn: string;
  alertsActive: string;
  alertsOff: string;
  alertsDenied: string;
  error: string;
  book: string;
  push: {
    gained: (n: number, required: number) => string;
    complete: (reward: string) => string;
    redeemed: (n: number, required: number) => string;
    adjusted: (n: number, required: number) => string;
    rebookTitle: string;
    rebook: (name: string) => string;
  };
};

export const CARD_TEXTS: Record<Locale, Texts> = {
  pt: {
    title: "O meu cartão",
    intro: "O seu cartão de carimbos do salão, sempre consigo no telemóvel.",
    ask: "Receber no WhatsApp",
    askMessage: "Quero o meu cartão",
    askNote: "A mensagem já vai escrita, é só enviar. Respondemos com o link do seu cartão, só para si.",
    invalid: "Este link já não é válido. Peça um novo pelo WhatsApp.",
    hello: (n) => `Olá, ${n}`,
    ready: (r) => `O seu cartão está completo! Já tem: ${r}. Peça a troca no salão.`,
    missing: (n, r) => (n === 1 ? `Falta 1 carimbo para: ${r}` : `Faltam ${n} carimbos para: ${r}`),
    install: "Ponha o cartão no telemóvel",
    installWhy: "Fica com um ícone, como uma app, e abre logo no seu cartão.",
    installButton: "Adicionar ao telemóvel",
    iosSteps: ["Toque no botão Partilhar", "Escolha “Adicionar ao ecrã principal”", "Toque em “Adicionar”"],
    iosOther: "Se não vir esta opção, abra este link no Safari.",
    androidSteps: ["Abra o menu do navegador (⋮)", "Toque em “Adicionar ao ecrã principal”"],
    alerts: "Avisos do cartão",
    alertsWhy: "Avisamos quando ganhar um carimbo ou um prémio, e quando estiver na altura de marcar a próxima visita.",
    alertsOn: "Ligar avisos",
    alertsActive: "Avisos ligados",
    alertsOff: "Desligar",
    alertsDenied: "Os avisos estão bloqueados. Pode ligá-los nas definições do telemóvel.",
    error: "Não foi possível. Tente outra vez.",
    book: "Marcar a próxima visita",
    push: {
      gained: (n, t) => `Ganhou mais um carimbo ✨ Já tem ${n} de ${t}.`,
      complete: (r) => `Cartão completo! 🎁 Já tem: ${r}.`,
      redeemed: (n, t) => `Prémio usado. Aproveite! 💛 O cartão tem agora ${n} de ${t}.`,
      adjusted: (n, t) => `O seu cartão foi atualizado: ${n} de ${t}.`,
      rebookTitle: "Já fez a próxima marcação?",
      rebook: (n) => `${n}, está na altura de voltar ao salão. Toque aqui para escolher o dia.`,
    },
  },
  en: {
    title: "My card",
    intro: "Your salon stamp card, always with you on your phone.",
    ask: "Get it on WhatsApp",
    askMessage: "I want my card",
    askNote: "The message is already written, just send it. We reply with a link to your card, only for you.",
    invalid: "This link is no longer valid. Ask for a new one on WhatsApp.",
    hello: (n) => `Hello, ${n}`,
    ready: (r) => `Your card is complete! You have earned: ${r}. Ask for it at the salon.`,
    missing: (n, r) => (n === 1 ? `1 stamp to go for: ${r}` : `${n} stamps to go for: ${r}`),
    install: "Put the card on your phone",
    installWhy: "You get an icon, like an app, that opens straight on your card.",
    installButton: "Add to my phone",
    iosSteps: ["Tap the Share button", "Choose “Add to Home Screen”", "Tap “Add”"],
    iosOther: "If you don't see this option, open this link in Safari.",
    androidSteps: ["Open the browser menu (⋮)", "Tap “Add to Home screen”"],
    alerts: "Card notifications",
    alertsWhy: "We let you know when you earn a stamp or a reward, and when it is time to book your next visit.",
    alertsOn: "Turn on notifications",
    alertsActive: "Notifications on",
    alertsOff: "Turn off",
    alertsDenied: "Notifications are blocked. You can turn them on in your phone settings.",
    error: "That didn't work. Please try again.",
    book: "Book my next visit",
    push: {
      gained: (n, t) => `You earned another stamp ✨ You now have ${n} of ${t}.`,
      complete: (r) => `Card complete! 🎁 You have earned: ${r}.`,
      redeemed: (n, t) => `Reward used. Enjoy! 💛 Your card now has ${n} of ${t}.`,
      adjusted: (n, t) => `Your card was updated: ${n} of ${t}.`,
      rebookTitle: "Have you booked your next visit?",
      rebook: (n) => `${n}, it's time to come back to the salon. Tap here to pick a day.`,
    },
  },
  fr: {
    title: "Ma carte",
    intro: "Votre carte à tampons du salon, toujours avec vous sur votre téléphone.",
    ask: "Recevoir sur WhatsApp",
    askMessage: "Je veux ma carte",
    askNote: "Le message est déjà écrit, il suffit de l'envoyer. Nous répondons avec le lien de votre carte, rien que pour vous.",
    invalid: "Ce lien n'est plus valable. Demandez-en un nouveau sur WhatsApp.",
    hello: (n) => `Bonjour, ${n}`,
    ready: (r) => `Votre carte est complète ! Vous avez gagné : ${r}. Demandez-le au salon.`,
    missing: (n, r) => (n === 1 ? `Encore 1 tampon pour : ${r}` : `Encore ${n} tampons pour : ${r}`),
    install: "Mettez la carte sur votre téléphone",
    installWhy: "Vous aurez une icône, comme une application, qui ouvre directement votre carte.",
    installButton: "Ajouter à mon téléphone",
    iosSteps: ["Touchez le bouton Partager", "Choisissez « Sur l'écran d'accueil »", "Touchez « Ajouter »"],
    iosOther: "Si vous ne voyez pas cette option, ouvrez ce lien dans Safari.",
    androidSteps: ["Ouvrez le menu du navigateur (⋮)", "Touchez « Ajouter à l'écran d'accueil »"],
    alerts: "Notifications de la carte",
    alertsWhy: "Nous vous prévenons quand vous gagnez un tampon ou un cadeau, et quand il est temps de prendre le prochain rendez-vous.",
    alertsOn: "Activer les notifications",
    alertsActive: "Notifications activées",
    alertsOff: "Désactiver",
    alertsDenied: "Les notifications sont bloquées. Vous pouvez les activer dans les réglages du téléphone.",
    error: "Cela n'a pas fonctionné. Réessayez.",
    book: "Prendre mon prochain rendez-vous",
    push: {
      gained: (n, t) => `Un tampon de plus ✨ Vous en avez ${n} sur ${t}.`,
      complete: (r) => `Carte complète ! 🎁 Vous avez gagné : ${r}.`,
      redeemed: (n, t) => `Cadeau utilisé. Profitez-en ! 💛 Votre carte a maintenant ${n} sur ${t}.`,
      adjusted: (n, t) => `Votre carte a été mise à jour : ${n} sur ${t}.`,
      rebookTitle: "Avez-vous pris votre prochain rendez-vous ?",
      rebook: (n) => `${n}, il est temps de revenir au salon. Touchez ici pour choisir le jour.`,
    },
  },
  es: {
    title: "Mi tarjeta",
    intro: "Su tarjeta de sellos del salón, siempre con usted en el móvil.",
    ask: "Recibir por WhatsApp",
    askMessage: "Quiero mi tarjeta",
    askNote: "El mensaje ya va escrito, solo tiene que enviarlo. Respondemos con el enlace de su tarjeta, solo para usted.",
    invalid: "Este enlace ya no es válido. Pida uno nuevo por WhatsApp.",
    hello: (n) => `Hola, ${n}`,
    ready: (r) => `¡Su tarjeta está completa! Ya tiene: ${r}. Pídalo en el salón.`,
    missing: (n, r) => (n === 1 ? `Falta 1 sello para: ${r}` : `Faltan ${n} sellos para: ${r}`),
    install: "Ponga la tarjeta en el móvil",
    installWhy: "Tendrá un icono, como una app, que abre directamente su tarjeta.",
    installButton: "Añadir a mi móvil",
    iosSteps: ["Toque el botón Compartir", "Elija “Añadir a pantalla de inicio”", "Toque “Añadir”"],
    iosOther: "Si no ve esta opción, abra este enlace en Safari.",
    androidSteps: ["Abra el menú del navegador (⋮)", "Toque “Añadir a pantalla de inicio”"],
    alerts: "Avisos de la tarjeta",
    alertsWhy: "Le avisamos cuando gane un sello o un premio, y cuando sea el momento de reservar la próxima visita.",
    alertsOn: "Activar avisos",
    alertsActive: "Avisos activados",
    alertsOff: "Desactivar",
    alertsDenied: "Los avisos están bloqueados. Puede activarlos en los ajustes del móvil.",
    error: "No ha sido posible. Inténtelo de nuevo.",
    book: "Reservar mi próxima visita",
    push: {
      gained: (n, t) => `Ha ganado otro sello ✨ Ya tiene ${n} de ${t}.`,
      complete: (r) => `¡Tarjeta completa! 🎁 Ya tiene: ${r}.`,
      redeemed: (n, t) => `Premio usado. ¡Disfrútelo! 💛 Su tarjeta tiene ahora ${n} de ${t}.`,
      adjusted: (n, t) => `Su tarjeta se ha actualizado: ${n} de ${t}.`,
      rebookTitle: "¿Ya ha reservado su próxima visita?",
      rebook: (n) => `${n}, es el momento de volver al salón. Toque aquí para elegir el día.`,
    },
  },
  de: {
    title: "Meine Karte",
    intro: "Ihre Stempelkarte vom Salon, immer auf dem Handy dabei.",
    ask: "Per WhatsApp erhalten",
    askMessage: "Ich möchte meine Karte",
    askNote: "Die Nachricht ist schon geschrieben, einfach absenden. Wir antworten mit dem Link zu Ihrer Karte, nur für Sie.",
    invalid: "Dieser Link ist nicht mehr gültig. Fordern Sie per WhatsApp einen neuen an.",
    hello: (n) => `Hallo, ${n}`,
    ready: (r) => `Ihre Karte ist voll! Sie bekommen: ${r}. Fragen Sie im Salon danach.`,
    missing: (n, r) => (n === 1 ? `Noch 1 Stempel bis: ${r}` : `Noch ${n} Stempel bis: ${r}`),
    install: "Karte aufs Handy legen",
    installWhy: "Sie erhalten ein Symbol wie bei einer App, das direkt Ihre Karte öffnet.",
    installButton: "Zum Handy hinzufügen",
    iosSteps: ["Tippen Sie auf „Teilen“", "Wählen Sie „Zum Home-Bildschirm“", "Tippen Sie auf „Hinzufügen“"],
    iosOther: "Falls Sie diese Option nicht sehen, öffnen Sie den Link in Safari.",
    androidSteps: ["Öffnen Sie das Browsermenü (⋮)", "Tippen Sie auf „Zum Startbildschirm hinzufügen“"],
    alerts: "Mitteilungen der Karte",
    alertsWhy: "Wir melden uns, wenn Sie einen Stempel oder eine Prämie erhalten und wenn es Zeit für den nächsten Termin ist.",
    alertsOn: "Mitteilungen einschalten",
    alertsActive: "Mitteilungen eingeschaltet",
    alertsOff: "Ausschalten",
    alertsDenied: "Mitteilungen sind blockiert. Sie können sie in den Handy-Einstellungen einschalten.",
    error: "Das hat nicht geklappt. Bitte noch einmal versuchen.",
    book: "Nächsten Termin buchen",
    push: {
      gained: (n, t) => `Ein Stempel mehr ✨ Sie haben jetzt ${n} von ${t}.`,
      complete: (r) => `Karte voll! 🎁 Sie bekommen: ${r}.`,
      redeemed: (n, t) => `Prämie eingelöst. Viel Freude! 💛 Ihre Karte hat jetzt ${n} von ${t}.`,
      adjusted: (n, t) => `Ihre Karte wurde aktualisiert: ${n} von ${t}.`,
      rebookTitle: "Haben Sie schon den nächsten Termin?",
      rebook: (n) => `${n}, es ist Zeit für den nächsten Besuch im Salon. Hier tippen und Tag wählen.`,
    },
  },
};

/** Que aviso dar quando o saldo passa de `before` para `after`. */
export function stampNotice(locale: Locale, before: number, after: number, required: number, reward: string): string {
  const t = CARD_TEXTS[locale].push;
  if (after >= required && before < required) return t.complete(reward);
  if (after > before) return after - before === 1 ? t.gained(after, required) : t.adjusted(after, required);
  return before - after >= required ? t.redeemed(after, required) : t.adjusted(after, required);
}
