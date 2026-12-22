import type { UiLanguageCode } from '../../constants/languageOptionsConstants';

// Small labels shared by, or scattered over, several screens.
// One row per key: English, French, Spanish.
const rows: Record<string, [string, string, string]> = {
  'uiLabels.close': ['Close', 'Fermer', 'Cerrar'],
  'uiLabels.admin': ['Admin', 'Admin', 'Admin'],
  'uiLabels.aiDisabled': [
    'AI features are not enabled in this deployment',
    'Les fonctionnalités d’IA ne sont pas activées sur ce déploiement',
    'Las funciones de IA no están activadas en esta instalación',
  ],
  // The chat component's notification banner.
  'uiLabels.push.enable': ['Enable notifications', 'Activer les notifications', 'Activar notificaciones'],
  'uiLabels.push.enableText': [
    'Get notified about new messages even when this tab is closed.',
    'Soyez averti des nouveaux messages même lorsque cet onglet est fermé.',
    'Recibe avisos de nuevos mensajes aunque esta pestaña esté cerrada.',
  ],
  'uiLabels.push.blocked': ['Notifications are blocked', 'Les notifications sont bloquées', 'Las notificaciones están bloqueadas'],
  'uiLabels.push.blockedText': [
    'To get message alerts, click the icon left of the address bar → Notifications → Allow, then reload.',
    'Pour recevoir les alertes de messages, cliquez sur l’icône à gauche de la barre d’adresse → Notifications → Autoriser, puis rechargez la page.',
    'Para recibir avisos de mensajes, haz clic en el icono a la izquierda de la barra de direcciones → Notificaciones → Permitir y recarga la página.',
  ],
  'uiLabels.languageLoadFailed': [
    'Could not load this language. Check your connection and try again.',
    'Impossible de charger cette langue. Vérifiez votre connexion et réessayez.',
    'No se pudo cargar este idioma. Comprueba tu conexión e inténtalo de nuevo.',
  ],
  'uiLabels.redirectLoginFailed': [
    'Login failed after redirect',
    'La connexion a échoué après la redirection',
    'El inicio de sesión falló tras la redirección',
  ],
  'uiLabels.removeTag': ['Remove {tag}', 'Supprimer {tag}', 'Quitar {tag}'],
  'uiLabels.copyRoomJid': ['Copy room JID', 'Copier le JID du salon', 'Copiar el JID de la sala'],
  'uiLabels.unknownApp': ['(unknown app)', '(application inconnue)', '(app desconocida)'],
  'uiLabels.deleteSummary': [
    '{done} of {total} deleted. {failed} failed: {errors}',
    '{done} sur {total} supprimées. Échecs ({failed}) : {errors}',
    '{done} de {total} eliminadas. Fallos ({failed}): {errors}',
  ],
  'uiLabels.chatsSub.label': ['Chats', 'Discussions', 'Chats'],
  'uiLabels.chatsSub.settings': ['Chat settings', 'Paramètres du chat', 'Ajustes del chat'],
  'uiLabels.chatsSub.appearance': ['Chat appearance', 'Apparence du chat', 'Aspecto del chat'],
  'uiLabels.flowTemplate.opening-menu': ['Opening menu', 'Menu d’accueil', 'Menú de inicio'],
  'uiLabels.flowTemplate.appointment': ['Appointment request', 'Demande de rendez-vous', 'Solicitud de cita'],
  'uiLabels.flowTemplate.lead-capture': ['Lead capture', 'Collecte de prospects', 'Captación de clientes potenciales'],
  'uiLabels.flowTemplate.intake': ['Intake questionnaire', 'Questionnaire préliminaire', 'Cuestionario inicial'],
  'uiLabels.flowTemplate.feedback': ['Feedback survey', 'Enquête de satisfaction', 'Encuesta de opinión'],
};

const column = (i: 0 | 1 | 2) => Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v[i]]));

export const uiLabels = {
  en: column(0),
  fr: column(1),
  es: column(2),
} satisfies Record<UiLanguageCode, Record<string, string>>;
