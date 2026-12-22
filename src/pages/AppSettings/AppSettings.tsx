import { TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { IconButton } from '@mui/material';
import classNames from 'classnames';
import { cloneDeep, isEqual } from 'lodash';
import { useEffect, useMemo, useState } from 'react';
import {
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { toast } from 'react-toastify';
import { actionUpdateApp } from '../../actions';
import { accessErrorMessage } from '../../utils/accessError';
import { IconExternalLink } from '../../components/Icons/IconExternalLink';
import { Loading } from '../../components/Loading';
import DeleteAppModal from '../../components/modal/DeleteAppModal';
import { ScrollHint } from '../../components/ScrollHint';
import TabApp from '../../components/TabApp';
import { deleteApp, httpGetAppTrustSafety, httpUpdateOneUser } from '../../http';
import { useTranslation } from '../../i18n/useTranslation';
import { AppTrustSafetyInfo, ModelAIbot, ModelApp, ModelAppDefaulRooom } from '../../models';
import { useAppStore } from '../../store/useAppStore';
import { Api } from './Api';
import { APPEARANCE_SECTION_PARAM, Appearance } from './Appearance';
import { Chats } from './Chats';
import { DeleteSetting } from './DeleteSetting';
import { HomeScreen } from './HomeScreen';
import { Menu } from './Menu';
import { getWelcomeOptions, type WelcomeOptions } from './welcomeOptions';
import { MobileApp } from './MobileApp';
import { SignonOptions } from './SignonOptions';
import { TrustSafety } from './TrustSafety';
import { AppCallsSettings } from './AppCallsSettings';
import { Visibility } from './Visibility';
import { WebApp } from './WebApp';
import { Webhooks } from './Webhooks';
import { EmailReportsEntry } from './EmailReportsEntry';
import { env } from '../../config/env';
import { isValidSupportContact, parseBlockedDomains } from '../../utils/suspension';
import { TsOverrideDraft, draftToOverrides, invalidOverrides, overridesToDraft } from '../../utils/trustSafety';
import { apiError } from '../../utils/apiError';
import { hostedAppUrl } from '../../utils/appHost';
import { AiModels } from './AiModels';

// Lifecycle tab name: "Delete or Archive" replaces the old "Delete" label.
// The page now exposes both reversible Archive and irreversible Hard delete
// (see DeleteSetting), so the tab name needs to advertise both.
const LIFECYCLE_TAB = 'Delete or Archive';
// Next to Sign-on options: the account-safety settings sit together.
const TRUST_SAFETY_TAB = 'Trust & Safety';
// The App's default chat model and its own AI endpoint (AiModels.tsx).
const AI_MODELS_TAB = 'AI models';

// 'AI Widget' moved to the App's AI assistant tab (/app/admin/apps/:id/assistant);
// old ?tab=AI+Widget links are redirected there below.
const LEGACY_AI_WIDGET_TAB = 'AI Widget';

const tabs = [
  'Web App',
  'Mobile App',
  'Appearance',
  'Sign-on options',
  TRUST_SAFETY_TAB,
  'Home screen',
  'Menu',
  'Chats',
  AI_MODELS_TAB,
  // Phase 1 follow-up: AI Bots tab moved out of per-App settings into a top-level
  // /app/admin/agents area (Agents are tenant-scoped, not app-scoped). The "Active Agent"
  // selector inside AI Widget below still handles per-App deployment.
  'Visibility & Privacy',
  'API',
  'Webhooks',
  'Email reports',
  LIFECYCLE_TAB,
];

// Old `?tab=` value of the chat component settings, redirected below.
const LEGACY_CHAT_COMPONENT_TAB = 'Chat component';

const tabsNew = {
  Publish: ['Web App', 'Mobile App'],
  UI: ['Appearance', 'Sign-on options', TRUST_SAFETY_TAB, 'Home screen', 'Menu'],
  System: ['Chats', AI_MODELS_TAB, 'Visibility & Privacy', 'API', 'Webhooks', 'Email reports', LIFECYCLE_TAB],
};

// `tabs` / `tabsNew` above are internal identifiers (compared against the
// `?tab=` URL search param and used as React keys) - they must stay in
// English/untranslated. These maps translate only the label actually shown
// to the user in the tab list.
const TAB_LABEL_KEYS: Record<string, string> = {
  'Web App': 'appSettings.tab.webApp',
  'Mobile App': 'appSettings.tab.mobileApp',
  Appearance: 'appSettings.tab.appearance',
  'Sign-on options': 'appSettings.tab.signOnOptions',
  [TRUST_SAFETY_TAB]: 'trustSafetyApp.tab',
  'Home screen': 'appSettings.tab.homeScreen',
  Menu: 'appSettings.tab.menu',
  Chats: 'appSettings.tab.chats',
  [AI_MODELS_TAB]: 'appSettings.tab.aiModels',
  'Visibility & Privacy': 'appSettings.tab.visibilityPrivacy',
  API: 'appSettings.tab.api',
  Webhooks: 'appSettings.tab.webhooks',
  'Email reports': 'appSettings.tab.emailReports',
  [LIFECYCLE_TAB]: 'appSettings.tab.deleteOrArchive',
};

// One line on top of each tab: what it is for.
const TAB_INTRO_KEYS: Record<string, string> = {
  'Web App': 'appGuide.settings.webApp',
  'Mobile App': 'appGuide.settings.mobileApp',
  Appearance: 'appGuide.settings.appearance',
  'Sign-on options': 'appGuide.settings.signOn',
  [TRUST_SAFETY_TAB]: 'appGuide.settings.trustSafety',
  'Home screen': 'appGuide.settings.homeScreen',
  Menu: 'appGuide.settings.menu',
  Chats: 'appGuide.settings.chats',
  [AI_MODELS_TAB]: 'appGuide.settings.aiModels',
  'Visibility & Privacy': 'appGuide.settings.visibility',
  API: 'appGuide.settings.api',
  Webhooks: 'appGuide.settings.webhooks',
  'Email reports': 'appGuide.settings.emailReports',
  [LIFECYCLE_TAB]: 'appGuide.settings.lifecycle',
};

const SECTION_LABEL_KEYS: Record<string, string> = {
  Publish: 'appSettings.section.publish',
  UI: 'appSettings.section.ui',
  System: 'appSettings.section.system',
};

export default function AppSettings() {
  const { appId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isNew = location.state?.isNew ?? false;

  const DOMAIN_NAME = env.VITE_DOMAIN_NAME;

  const { t, language } = useTranslation();
  const apps = useAppStore((s) => s.apps);
  const currentUser = useAppStore((s) => s.currentUser);
  const [app, setApp] = useState<ModelApp | undefined>(undefined);

  const [searchParams, setSearchParams] = useSearchParams();

  const tabFromUrl = searchParams.get('tab');

  // The AI Widget tab is now the App's AI assistant tab.
  useEffect(() => {
    if (tabFromUrl === LEGACY_AI_WIDGET_TAB && appId) {
      navigate(`/app/admin/apps/${appId}/assistant`, { replace: true });
    }
  }, [tabFromUrl, appId, navigate]);

  // The Chat component tab now lives in Appearance > Chat; keep old links working.
  useEffect(() => {
    if (tabFromUrl === LEGACY_CHAT_COMPONENT_TAB) {
      setSearchParams(
        { tab: 'Appearance', [APPEARANCE_SECTION_PARAM]: 'chat' },
        { replace: true }
      );
    }
  }, [tabFromUrl, setSearchParams]);

  const initialTabIndex = tabs.includes(tabFromUrl ?? '')
    ? tabs.indexOf(tabFromUrl!)
    : 0;
  const [selectedIndex, setSelectedIndex] = useState(initialTabIndex);


  useEffect(() => {
    if (
      tabs.includes(tabFromUrl ?? '') &&
      tabs.indexOf(tabFromUrl!) !== selectedIndex
    ) {
      setSelectedIndex(tabs.indexOf(tabFromUrl!));
    }
  }, [tabFromUrl]);

  // On a phone the tab list scrolls sideways: keep the open tab in view.
  const appLoaded = Boolean(app);
  useEffect(() => {
    const strip = document.querySelector('[data-settings-tabs]');
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    strip.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedIndex, appLoaded]);

  const handleTabChange = (index: number) => {
    if (tabs[index] !== tabFromUrl) {
      setSearchParams({ tab: tabs[index] }, { replace: true });
    }
    setSelectedIndex(index);
  };

  const [loading, setLoading] = useState(false);
  const [isDelete, setIsDelete] = useState(false);
  const [isModified, setIsModified] = useState(false);
  // Unsaved changes: confirm before leaving the page, in the app and on a
  // reload or tab close.
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    isModified && currentLocation.pathname !== nextLocation.pathname
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(t('appSettings.unsavedLeave'))) blocker.proceed();
    else blocker.reset();
  }, [blocker, t]);
  useEffect(() => {
    if (!isModified) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isModified]);
  const [initialState, setInitialState] = useState({});

  // appearance tab
  const [displayName, setDisplayName] = useState('');
  const [tagline, setTagline] = useState('');
  const [coinName, setCoinName] = useState('');
  const [color, setColor] = useState('');
  const [welcome, setWelcome] = useState<WelcomeOptions>(() => getWelcomeOptions());
  const [logoImage, setLogoImage] = useState('');
  const [sublogoImage, setSublogoImage] = useState('');

  // signon tab
  const [enableEmail, setEnableEmail] = useState(false);
  const [enableGoogle, setEnableGoogle] = useState(false);
  const [enableApple, setEnableApple] = useState(false);
  const [enableFacebook, setEnableFacebook] = useState(false);
  const [enableMetamask, setEnableMetamask] = useState(false);

  // web app
  const [domainName, setDomainName] = useState('');
  const [firebaseWebConfigString, setFirebaseWebConfigString] = useState('');

  // AI bot
  const [aiBot, setAiBot] = useState<ModelAIbot>({} as ModelAIbot);

  // mobile app
  const [bundleId, setBundleId] = useState('');
  const [googleServicesJson, setGoogleServicesJson] = useState('');
  const [googleServiceInfoPlist, setGoogleServiceInfoPlist] = useState('');

  const [availableMenuItems, setAvailableMenuItems] = useState({
    chats: false,
    profile: false,
    settings: false,
  });

  // home
  const [afterLoginPage, setAfterLoginPage] = useState('');

  // visibility
  const [defaultAccessAssetsOpen, setDefaultAccessAssetsOpen] = useState(false);
  const [defaultAccessProfileOpen, setDefaultAccessProfileOpen] =
    useState(false);
  const [usersCanFree, setUsersCanFree] = useState(false);

  // sign-on. Held under the App's own (negative) field name so the value that
  // travels to the API is never second-guessed; SignonOptions flips it for the
  // positively-phrased checkbox and nothing else in the app inverts it.
  const [userRegistrationDisabled, setUserRegistrationDisabled] =
    useState(false);
  // Security policy: admins/owners of this app are steered to MFA enrolment
  // at login. Plain positive boolean; absent on older apps means off.
  const [requireMfaForAdmins, setRequireMfaForAdmins] = useState(false);
  // Account suspension settings: the contact shown to suspended users, and
  // the blocked sign-up email domains, edited as one pattern per line.
  const [supportContact, setSupportContact] = useState('');
  const [signupBlockedDomainsText, setSignupBlockedDomainsText] = useState('');
  // Trust & Safety overrides ('' = follow the server value), and the policy
  // of this App (server and effective values) they are checked against.
  const [tsDraft, setTsDraft] = useState<TsOverrideDraft>(() => overridesToDraft(null));
  const [tsInfo, setTsInfo] = useState<AppTrustSafetyInfo | null>(null);
  const [tsLoadError, setTsLoadError] = useState<string | null>(null);

  // chats
  const [allowUsersToCreateRooms, setAllowUsersToCreateRooms] = useState(false);
  // Per-app opt-in for end-to-end encrypted 1:1 chats. Off is the platform
  // default, so an app that predates the field reads as off. The install-wide
  // VITE_E2EE_ENABLED gate is checked in the Chats tab, which hides the row
  // entirely on deployments that do not support e2ee.
  const [e2eeEnabled, setE2eeEnabled] = useState(false);
  // Per-App voice/video calls and scheduled calls (unset on the App = on).
  const [callsEnabled, setCallsEnabled] = useState(true);
  const [scheduledCallsEnabled, setScheduledCallsEnabled] = useState(true);

  // Default identity stamped on broadcast announcements (per-app default; can
  // still be overridden per-broadcast in the Chats tab). Without this the
  // chat-component renders broadcasts as "Deleted User" because the system
  // chat account JID is not in usersSet.
  const [broadcastSenderName, setBroadcastSenderName] = useState('');
  const [broadcastSenderPhotoUrl, setBroadcastSenderPhotoUrl] = useState('');

  const [defaultChatRooms, setDefaultChatRooms] = useState<
    Array<ModelAppDefaulRooom>
  >([]);

  const checkIfModified = () => {
    const currentState = {
      displayName,
      tagline,
      welcome,
      coinName,
      color,
      logoImage,
      sublogoImage,
      enableEmail,
      enableGoogle,
      enableApple,
      enableFacebook,
      enableMetamask,
      userRegistrationDisabled,
      requireMfaForAdmins,
      supportContact,
      signupBlockedDomainsText,
      tsDraft,
      domainName,
      firebaseWebConfigString,
      bundleId,
      googleServicesJson,
      googleServiceInfoPlist,
      availableMenuItems,
      afterLoginPage,
      defaultAccessAssetsOpen,
      defaultAccessProfileOpen,
      usersCanFree,
      allowUsersToCreateRooms,
      e2eeEnabled,
      callsEnabled,
      scheduledCallsEnabled,
      broadcastSenderName,
      broadcastSenderPhotoUrl,
      aiBot: cloneDeep(aiBot),
    };
    const isModified = !isEqual(initialState, currentState);
    setIsModified(isModified);
  };

  useEffect(() => {
    checkIfModified();
  }, [
    displayName,
    tagline,
    welcome,
    coinName,
    color,
    logoImage,
    sublogoImage,
    enableEmail,
    enableGoogle,
    enableApple,
    enableFacebook,
    enableMetamask,
    userRegistrationDisabled,
    requireMfaForAdmins,
    supportContact,
    signupBlockedDomainsText,
    tsDraft,
    domainName,
    firebaseWebConfigString,
    bundleId,
    googleServicesJson,
    googleServiceInfoPlist,
    availableMenuItems,
    afterLoginPage,
    defaultAccessAssetsOpen,
    defaultAccessProfileOpen,
    usersCanFree,
    allowUsersToCreateRooms,
    e2eeEnabled,
    callsEnabled,
    scheduledCallsEnabled,
    broadcastSenderName,
    broadcastSenderPhotoUrl,
    aiBot,
  ]);

  useEffect(() => {
    if (app) {
      const initialData = {
        displayName: app.displayName || '',
        tagline: app.appTagline || '',
        welcome: getWelcomeOptions(app),
        coinName: app.coinName || '',
        color: app.primaryColor || '',
        logoImage: app.logoImage,
        sublogoImage: app.sublogoImage,
        enableEmail: app.signonOptions.includes('email'),
        enableGoogle: app.signonOptions.includes('google'),
        enableApple: app.signonOptions.includes('apple'),
        enableFacebook: app.signonOptions.includes('facebook'),
        enableMetamask: app.signonOptions.includes('metamask'),
        userRegistrationDisabled: Boolean(app.userRegistrationDisabled),
        requireMfaForAdmins: Boolean(app.requireMfaForAdmins),
        supportContact: app.supportContact || '',
        signupBlockedDomainsText: (app.signupBlockedEmailDomains || []).join('\n'),
        tsDraft: overridesToDraft(app.trustSafety),
        domainName: app.domainName,
        firebaseWebConfigString: app.firebaseWebConfigString || '',
        bundleId: app.bundleId,
        googleServicesJson: app.googleServicesJson,
        googleServiceInfoPlist: app.googleServiceInfoPlist,
        availableMenuItems: app.availableMenuItems,
        afterLoginPage: app.afterLoginPage,
        defaultAccessAssetsOpen: app.defaultAccessAssetsOpen,
        defaultAccessProfileOpen: app.defaultAccessProfileOpen,
        usersCanFree: app.usersCanFree,
        allowUsersToCreateRooms: app.allowUsersToCreateRooms,
        e2eeEnabled: Boolean(app.e2eeEnabled),
        callsEnabled: app.callsEnabled !== false,
        scheduledCallsEnabled: app.scheduledCallsEnabled !== false,
        // Pre-fill the broadcast sender fields if previously saved; otherwise
        // leave blank and rely on the server-side fallback to app.displayName.
        broadcastSenderName: app.broadcastSender?.name || '',
        broadcastSenderPhotoUrl: app.broadcastSender?.photoUrl || '',
        aiBot: cloneDeep(app.aiBot),
      };

      setBroadcastSenderName(initialData.broadcastSenderName);
      setBroadcastSenderPhotoUrl(initialData.broadcastSenderPhotoUrl);
      setInitialState(initialData);
    }
  }, [app]);

  const onSave = async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: any = {};

    // appearance
    if (!isEqual(welcome, getWelcomeOptions(app))) Object.assign(body, welcome);
    if (displayName) {
      body.displayName = displayName;
    }

    if (tagline) {
      body.appTagline = tagline;
    }

    if (coinName) {
      body.coinName = coinName;
    }

    if (color) {
      body.primaryColor = color;
    }

    if (logoImage) {
      body.logoImage = logoImage;
    }

    if (sublogoImage) {
      body.sublogoImage = sublogoImage;
    }

    // signon
    const signonOptions = [];

    if (enableEmail) {
      signonOptions.push('email');
    }

    if (enableGoogle) {
      signonOptions.push('google');
    }

    if (enableApple) {
      signonOptions.push('apple');
    }

    if (enableFacebook) {
      signonOptions.push('facebook');
    }

    if (enableMetamask) {
      signonOptions.push('metamask');
    }

    body.signonOptions = signonOptions;

    // Sent unconditionally (and as a plain boolean) so the owner can re-open
    // registration as well as close it. Never inverted outside SignonOptions.
    body.userRegistrationDisabled = userRegistrationDisabled;
    body.requireMfaForAdmins = requireMfaForAdmins;

    // Suspension settings. Sent unconditionally so either can be cleared;
    // invalid input stops the save (SignonOptions marks the field).
    const trimmedSupportContact = supportContact.trim();
    const blockedDomains = parseBlockedDomains(signupBlockedDomainsText);
    if (!isValidSupportContact(trimmedSupportContact) || blockedDomains.invalid.length) {
      toast.error(t('userSuspension.settings.invalidToast'));
      return;
    }
    body.supportContact = trimmedSupportContact;
    body.signupBlockedEmailDomains = blockedDomains.patterns;

    // Trust & Safety overrides: only when edited, so an App saved before the
    // API knew the field is not touched. Looser values stop the save.
    const tsInitial = (initialState as { tsDraft?: TsOverrideDraft }).tsDraft;
    if (!isEqual(tsInitial, tsDraft)) {
      if (invalidOverrides(tsDraft, tsInfo?.install).length) {
        toast.error(t('trustSafetyApp.invalidToast'));
        return;
      }
      body.trustSafety = draftToOverrides(tsDraft, tsInitial);
    }

    // web app
    if (domainName) {
      body.domainName = domainName;
    }

    if (firebaseWebConfigString) {
      body.firebaseWebConfigString = firebaseWebConfigString;
    }

    // mobile
    if (bundleId) {
      body.bundleId = bundleId;
    }

    if (googleServicesJson) {
      body.googleServicesJson = googleServicesJson;
    }

    if (googleServiceInfoPlist) {
      body.googleServiceInfoPlist = googleServiceInfoPlist;
    }

    // home
    if (afterLoginPage) {
      body.afterLoginPage = afterLoginPage;
    }

    //AI bot
    if (Object.keys(aiBot).length > 0) {
      if (aiBot.prompt != null) body.botPrompt = aiBot.prompt;
      if (aiBot.greetingMessage != null)
        body.botGreetingMessage = aiBot.greetingMessage;
      if (aiBot.trigger != null) body.botTrigger = aiBot.trigger;
      if (aiBot.chatId) body.botChatId = aiBot.chatId;
      if (aiBot.isRAG != null) body.botIsRAG = aiBot.isRAG;
    }

    if (
      aiBot.userId &&
      app?.aiBot?.user &&
      (aiBot.user.lastName !== app?.aiBot?.user?.lastName ||
        aiBot.user.firstName !== app?.aiBot?.user?.firstName)
    ) {
      if (!aiBot.user.firstName?.trim()) {
        toast.warning(t('appSettings.toast.botNameTooShort'));
      }

      if (app?.creatorId === currentUser?._id) {
        await httpUpdateOneUser(appId as string, aiBot.userId, {
          lastName: aiBot.user.lastName,
          firstName: aiBot.user.firstName,
        });
      }
    }

    body.allowUsersToCreateRooms = allowUsersToCreateRooms;
    body.e2eeEnabled = e2eeEnabled;
    // Calls switches (Trust & Safety tab): sent only when changed.
    if (callsEnabled !== (app?.callsEnabled !== false)) body.callsEnabled = callsEnabled;
    if (scheduledCallsEnabled !== (app?.scheduledCallsEnabled !== false)) body.scheduledCallsEnabled = scheduledCallsEnabled;

    // Default broadcast sender (per-app). Always send both fields so an
    // operator can blank either of them from the UI; the backend's
    // putAppV1.service expands this object into dot-notation paths so a
    // partial update doesn't silently clobber the other field.
    body.broadcastSender = {
      name: broadcastSenderName,
      photoUrl: broadcastSenderPhotoUrl,
    };

    if (appId) {
      actionUpdateApp(appId, body).then(() => {
        toast(t('appSettings.toast.settingsApplied'));
        setInitialState({
          displayName,
          tagline,
          welcome,
          coinName,
          color,
          logoImage,
          sublogoImage,
          enableEmail,
          enableGoogle,
          enableApple,
          enableFacebook,
          enableMetamask,
          userRegistrationDisabled,
          requireMfaForAdmins,
          supportContact,
          signupBlockedDomainsText,
          tsDraft,
          domainName,
          firebaseWebConfigString,
          bundleId,
          googleServicesJson,
          googleServiceInfoPlist,
          availableMenuItems,
          afterLoginPage,
          defaultAccessAssetsOpen,
          defaultAccessProfileOpen,
          usersCanFree,
          allowUsersToCreateRooms,
          e2eeEnabled,
          callsEnabled,
          scheduledCallsEnabled,
          broadcastSenderName,
          broadcastSenderPhotoUrl,
          aiBot,
        });
        setIsModified(false);
      }).catch((e) => toast.error(accessErrorMessage(e, t)));
    }
  };

  const onExternalClick = () => {
    if (app) {
      window.open(hostedAppUrl(app.domainName), '_blank');
    }
  };

  // AI feature umbrella surfaced from deploy.yml -> features.ai_service. When
  // false, the AI Widget tab below renders disabled (visible but non-clickable)
  // and the AIWidget panel itself goes into read-only "preview" mode.
  const aiEnabled =
    env.VITE_AI_FEATURE_ENABLED === 'true';

  const tabsMemo = useMemo(() => {
    return Object.entries(tabsNew).flatMap(([sectionTitle, items]) => {
      // Section headers only make sense on the vertical rail (lg+). In the
      // horizontal strip below lg they'd sit inline between the tabs and read
      // as tabs themselves, so they're dropped there.
      const sectionHeader = (
        <div
          key={`section-${sectionTitle}`}
          className="hidden lg:block text-md font-bold uppercase text-black lg:py-3 lg:px-2"
        >
          {t(SECTION_LABEL_KEYS[sectionTitle] ?? sectionTitle)}
        </div>
      );

      const tabItems = items.map((tab, index) => {
        if (tab === LIFECYCLE_TAB && domainName === DOMAIN_NAME) {
          return null;
        }

        const tabDisabled = false;
        return (
          <TabApp
            key={`${tab}_${index}`}
            text={t(TAB_LABEL_KEYS[tab] ?? tab)}
            last={tab === LIFECYCLE_TAB}
            disabled={tabDisabled}
            breakpoint="lg"
          />
        );
      });

      return [sectionHeader, ...tabItems];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [DOMAIN_NAME, domainName, aiEnabled, language]);

  useEffect(() => {
    if (apps) {
      const result = apps.find((app) => app._id === appId);
      if (result) {
        setApp(result);
      }
    }
  }, [apps, appId]);

  // Server and effective Trust & Safety values of this App. An apps list that
  // does not carry trustSafety yet takes the App values from this answer.
  useEffect(() => {
    if (!appId) return;
    let cancelled = false;
    setTsLoadError(null);
    httpGetAppTrustSafety(appId)
      .then((r) => {
        if (cancelled) return;
        setTsInfo(r.data);
        const stored = apps.find((a) => a._id === appId)?.trustSafety;
        if (stored === undefined && r.data.app) {
          const fromApi = overridesToDraft(r.data.app);
          setTsDraft(fromApi);
          setInitialState((s) => ({ ...s, tsDraft: fromApi }));
        }
      })
      .catch((e) => {
        if (cancelled) return;
        // An API without Trust & Safety: the section shows the plain form.
        if ((e as { response?: { status?: number } })?.response?.status === 404) return;
        setTsLoadError(apiError(e, '').message);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId]);

  const handleDelete = async () => {
    if (!app) {
      return;
    }

    setLoading(true);

    try {
      await deleteApp(app._id).then(() => {
        toast.success(t('appSettings.toast.appDeleted'));
        setIsDelete(false);
        navigate('/app/admin/apps', { replace: true });
      });
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!app) return;

    if (
      app.aiBot &&
      (!app.aiBot?.user?.lastName || !app.aiBot?.user?.firstName)
    ) {
      setAiBot({
        ...app.aiBot,
        user: {
          ...aiBot?.user,
          firstName: aiBot?.user?.firstName || '',
          lastName: aiBot?.user?.lastName || '',
        },
      });
    } else {
      setAiBot(app.aiBot || {});
    }

    setDisplayName(app.displayName || '');
    setTagline(app.appTagline || '');
    setWelcome(getWelcomeOptions(app));
    setCoinName(app.coinName || '');
    setColor(app.primaryColor || '');
    setLogoImage(app.logoImage);
    setSublogoImage(app.sublogoImage);
    setEnableEmail(app.signonOptions.includes('email'));
    setEnableGoogle(app.signonOptions.includes('google'));
    setEnableApple(app.signonOptions.includes('apple'));
    setEnableFacebook(app.signonOptions.includes('facebook'));
    setEnableMetamask(app.signonOptions.includes('metamask'));
    // The admin apps list is stored unmapped, so a legacy App document can
    // arrive with no such key; absent means registration allowed.
    setUserRegistrationDisabled(Boolean(app.userRegistrationDisabled));
    setRequireMfaForAdmins(Boolean(app.requireMfaForAdmins));
    setSupportContact(app.supportContact || '');
    setSignupBlockedDomainsText((app.signupBlockedEmailDomains || []).join('\n'));
    setTsDraft(overridesToDraft(app.trustSafety));
    setDomainName(app.domainName);
    setFirebaseWebConfigString(
      app.firebaseWebConfigString ? app.firebaseWebConfigString : ''
    );
    setBundleId(app.bundleId);
    setGoogleServicesJson(app.googleServicesJson);
    setGoogleServiceInfoPlist(app.googleServiceInfoPlist);
    setAvailableMenuItems(app.availableMenuItems);
    setAfterLoginPage(app.afterLoginPage);
    setDefaultAccessAssetsOpen(app.defaultAccessAssetsOpen);
    setDefaultAccessProfileOpen(app.defaultAccessProfileOpen);
    setUsersCanFree(app.usersCanFree);
    setAllowUsersToCreateRooms(app.allowUsersToCreateRooms);
    setE2eeEnabled(Boolean(app.e2eeEnabled));
    setCallsEnabled(app.callsEnabled !== false);
    setScheduledCallsEnabled(app.scheduledCallsEnabled !== false);
    setDefaultChatRooms(app.defaultRooms);
  }, [app]);

  useEffect(() => {
    if (isNew) {
      navigate(location.pathname, {
        replace: true,
        state: { from: location.pathname + location.search, isNew: false },
      });
    }
  }, [isNew, location.pathname, location.search, navigate]);

  if (!app) {
    return <div></div>;
  }

  return (
    <div className="h-full grid grid-rows-[1fr,_57px] lg:grid-rows-[57px,_1fr] gap-y-[16px]">
      {/* <div className="px-4 pt-4">
        {showProgress && (
          <ProgressCreateApp
            isAppearanceAdjusted={isAppearance}
            isEndUserCreated={Boolean(
              app?.stats?.totalRegistered && app.stats.totalRegistered > 0
            )}
            onClose={() => setShowProgress(false)}
          />
        )}
      </div> */}

      <div className="px-4 pb-4 lg:px-0 row-start-2 border-b-0 lg:row-start-1 flex w-full lg:justify-between items-center lg:border-b border-b-gray-200">
        <div className="ms-4 hidden lg:block font-varela text-[24px]">
          <span>{t('appSettings.heading')}</span>
          <IconButton
            size="small"
            sx={{ marginLeft: 1, verticalAlign: 'middle' }}
            aria-label={t('appSettings.infoAriaLabel')}
            // The old "Choose your path" guide is retired: next steps live on
            // the App's Home, and new Apps start from the start screen.
            onClick={() => navigate(`/app/admin/apps/${appId}`)}
          >
            <InfoOutlinedIcon fontSize="small" />
          </IconButton>
        </div>
        <div className="flex w-full lg:w-auto items-center">
          {isModified && (
            <span role="status" data-testid="settings-unsaved" className="me-3 min-w-0 text-sm text-amber-700 lg:whitespace-nowrap dark:text-amber-300">
              {t('appSettings.unsaved')}
            </span>
          )}
          <button
            onClick={onExternalClick}
            aria-label={t('appGuide.openApp')}
            title={t('appGuide.openApp')}
            className="me-4 w-[40px] h-[40px] flex items-center justify-center rounded-xl hover:bg-brand-hover"
          >
            <IconExternalLink />
          </button>
          <button
            onClick={onSave}
            className={classNames(
              'border w-full lg:w-[184px] p-2 rounded-xl px-4',
              // Disabled: a muted button that stays readable in the dark theme.
              isModified
                ? 'bg-brand-500 hover:bg-brand-400 text-white'
                : 'cursor-not-allowed border-gray-300 bg-gray-200 text-gray-600 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300'
            )}
            disabled={!isModified}
          >
            {t('appSettings.saveButton')}
          </button>
        </div>
      </div>
      <TabGroup
        className="grid here h-full overflow-hidden grid-rows-[46px,_1fr] gap-y-[16px] lg:grid-rows-1 lg:grid-cols-[308px,_1fr] px-4"
        selectedIndex={selectedIndex}
        onChange={handleTabChange}
      >
        {/* Below lg the tab list is a horizontal scroll strip with a hidden
            scrollbar; ScrollHint shows there is more. `lg:contents` drops this wrapper out of the
            grid at lg so the TabList becomes the sidebar column again. */}
        <ScrollHint className="lg:contents">
          <TabList data-settings-tabs className="flex scroll-px-14 flex-row items-stretch h-full lg:h-auto lg:flex-col hide-scroll lg:mb-0 border-b border-gray-200 lg:border-b-0 lg:pe-4 overflow-auto lg:border-e lg:border-gray-200">
            {tabsMemo}
          </TabList>
        </ScrollHint>
        <TabPanels className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto,_minmax(0,1fr)] overflow-hidden">
          <p data-testid="settings-intro" className="mb-4 font-sans text-sm text-gray-600 lg:ms-4">
            {t(TAB_INTRO_KEYS[tabs[selectedIndex]] ?? '')}
          </p>

          <TabPanel
            key="Web App"
            className="grid grid-rows-1 lg:ms-4 h-full "
            // className="grid grid-rows-[auto,_368px] 2xl:grid-rows-1 2xl:gap-x-[40px] 2xl:grid-cols-[416px,_1fr] lg:ms-4 h-full "
          >
            <WebApp
              appId={appId as string}
              aiBot={aiBot}
              setAiBot={setAiBot}
              defaultChatRooms={defaultChatRooms}
              isDisabled={app?.creatorId !== currentUser?._id}
              domainName={domainName}
              setDomainName={setDomainName}
              firebaseWebConfigString={firebaseWebConfigString}
              setFirebaseWebConfigString={setFirebaseWebConfigString}
              primaryColor={app.primaryColor}
              onExternalClick={onExternalClick}
            />
          </TabPanel>

          <TabPanel
            key="Mobile App"
            className="grid grid-rows-1 lg:ms-4 h-full "
          >
            <MobileApp
              appId={appId as string}
              primaryColor={app.primaryColor}
              firebaseServiceAccountUploaded={
                !!app.firebaseServiceAccountUploaded
              }
              apnsKeyUploaded={!!app.apnsKeyUploaded}
              bundleId={app.bundleId}
            />
          </TabPanel>

          <TabPanel
            key="Appearance"
            // Appearance lays out its own sections (sign-in screen / chat).
            className="lg:ms-4 h-full min-w-0 overflow-y-auto"
          >
            <Appearance
              appId={appId as string}
              welcome={welcome}
              updateWelcome={(patch) => setWelcome((previous) => ({ ...previous, ...patch }))}
              brandColor={app.primaryColor}
              isBaseApp={app.isBaseApp}
              previewUrl={`${domainName || app.domainName || 'app'}.${env.VITE_HOSTED_APPS_ROOT_DOMAIN || env.VITE_ROOT_DOMAIN || 'ethora.com'}`}
              displayName={displayName}
              setDisplayName={setDisplayName}
              tagline={tagline}
              setTagline={setTagline}
              color={color}
              setColor={setColor}
              logoImage={logoImage}
              setLogoImage={setLogoImage}
            />
          </TabPanel>

          <TabPanel
            key="Sign-on options"
            className="grid grid-rows-1 lg:ms-4 h-full "
          >
            <SignonOptions
              userRegistrationDisabled={userRegistrationDisabled}
              setUserRegistrationDisabled={setUserRegistrationDisabled}
              requireMfaForAdmins={requireMfaForAdmins}
              setRequireMfaForAdmins={setRequireMfaForAdmins}
              supportContact={supportContact}
              setSupportContact={setSupportContact}
              signupBlockedDomainsText={signupBlockedDomainsText}
              setSignupBlockedDomainsText={setSignupBlockedDomainsText}
              enableEmail={enableEmail}
              setEnableEmail={setEnableEmail}
              enableGoogle={enableGoogle}
              setEnableGoogle={setEnableGoogle}
              enableApple={enableApple}
              setEnableApple={setEnableApple}
              enableFacebook={enableFacebook}
              setEnableFacebook={setEnableFacebook}
              enableMetamask={enableMetamask}
              setEnableMetamask={setEnableMetamask}
              firebaseWebConfigString={firebaseWebConfigString}
            />
          </TabPanel>

          <TabPanel
            key={TRUST_SAFETY_TAB}
            className="grid grid-rows-1 lg:ms-4 h-full overflow-hidden"
          >
            <TrustSafety info={tsInfo} loadError={tsLoadError} draft={tsDraft} setDraft={setTsDraft} />
            <AppCallsSettings
              callsEnabled={callsEnabled}
              scheduledCallsEnabled={scheduledCallsEnabled}
              setCallsEnabled={setCallsEnabled}
              setScheduledCallsEnabled={setScheduledCallsEnabled}
            />
          </TabPanel>

          <TabPanel
            key="Home Screen"
            className="grid grid-rows-1 lg:ms-4 h-full "
          >
            <HomeScreen
              afterLoginPage={afterLoginPage}
              setAfterLoginPage={setAfterLoginPage}
              primaryColor={app.primaryColor}
            />
          </TabPanel>

          <TabPanel key="Menu" className="grid grid-rows-1 lg:ms-4 h-full ">
            <Menu
              availableMenuItems={availableMenuItems}
              setAvailableMenuItems={setAvailableMenuItems}
            />
          </TabPanel>

          <TabPanel
            key="Chats"
            className="grid overflow-hidden grid-rows-1 lg:ms-4 h-full"
          >
            <Chats
              allowUsersToCreateRooms={allowUsersToCreateRooms}
              setAllowUsersToCreateRooms={setAllowUsersToCreateRooms}
              e2eeEnabled={e2eeEnabled}
              setE2eeEnabled={setE2eeEnabled}
              defaultChatRooms={defaultChatRooms}
              setDefaultChatRooms={setDefaultChatRooms}
              appId={appId as string}
              broadcastSenderName={broadcastSenderName}
              setBroadcastSenderName={setBroadcastSenderName}
              broadcastSenderPhotoUrl={broadcastSenderPhotoUrl}
              setBroadcastSenderPhotoUrl={setBroadcastSenderPhotoUrl}
            />
          </TabPanel>

          <TabPanel key={AI_MODELS_TAB} className="grid grid-rows-1 lg:ms-4 h-full overflow-y-auto">
            {appId && <AiModels appId={appId} />}
          </TabPanel>

          {/* Phase 1 follow-up: AI Bots tab removed (now lives at /app/admin/agents).
              Inviting a specific agent into a chat happens from System > Chats > "+ Add Bot",
              and the per-App AI Widget responder is picked via the ActiveAgentSelector banner
              at the top of the AI Widget tab. */}

          {/* <TabPanel key="Rewards" className="grid grid-rows-1 lg:ms-4 h-full ">
            <CryptoRewards coinName={coinName} setCoinName={setCoinName} />
          </TabPanel> */}

          <TabPanel
            key="Visibility & Privacy"
            className="grid grid-rows-1 lg:ms-4 h-full"
          >
            <Visibility
              defaultAccessAssetsOpen={defaultAccessAssetsOpen}
              setDefaultAccessAssetsOpen={setDefaultAccessAssetsOpen}
              defaultAccessProfileOpen={defaultAccessProfileOpen}
              setDefaultAccessProfileOpen={setDefaultAccessProfileOpen}
              usersCanFree={usersCanFree}
              setUsersCanFree={setUsersCanFree}
            />
          </TabPanel>

          <TabPanel key="API" className="grid grid-rows-1 lg:ms-4 h-full">
            <Api app={app} />
          </TabPanel>

          <TabPanel key="Webhooks" className="grid grid-rows-1 lg:ms-4 h-full overflow-y-auto">
            <Webhooks app={app} />
          </TabPanel>

          <TabPanel key="Email reports" className="grid grid-rows-1 lg:ms-4 h-full overflow-y-auto">
            <EmailReportsEntry />
          </TabPanel>

          {domainName !== DOMAIN_NAME && (
            <TabPanel key={LIFECYCLE_TAB} className="grid grid-rows-1 lg:ms-4 h-full overflow-y-auto">
              {/* DeleteSetting now owns the archive/restore/hard-delete UI in
                  full; the old DeleteAppModal call below is kept dark until
                  removed in a follow-up sweep so the imports don't strand. */}
              <DeleteSetting app={app} onChanged={() => navigate('/app/admin/apps', { replace: true })} />
            </TabPanel>
          )}
        </TabPanels>
      </TabGroup>

      {/* Legacy modal kept wired but no longer reachable from DeleteSetting.
          Slated for removal once we're sure nothing else opens it. */}
      {isDelete && (
        <DeleteAppModal
          appName={displayName}
          onClose={() => setIsDelete(false)}
          handleDelete={handleDelete}
          show={isDelete}
        />
      )}

      {/* {isInfo && (
        <InfoAppModal
          appName={displayName}
          domainName={app.domainName}
          onClose={() => setIsInfo(false)}
          show={isInfo}
          primaryColor={app.primaryColor}
          appId={app._id}
          navigate={navigate}
        />
      )} */}

      {loading && <Loading />}
    </div>
  );
}
