"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";

export type UiLang = "my" | "en";

export const UI_STRINGS = {
  my: {
    brand: "စာအုပ်စင်",
    brandSub: "Sar Oak Sin",
    uploadBtn: "စာအုပ်တင်မယ်",
    uploadFirstBtn: "ပထမဆုံး စာအုပ်တင်မယ်",
    settingsTooltip: "အပြင်အဆင်နှင့် ဆက်တင်",
    currentlyReading: "လက်ရှိ ဖတ်နေသော စာအုပ်",
    continueChapter: (ch: number) => `အခန်း ${ch} ဆက်ဖတ်မယ်`,
    readOriginalFirstChapter: "အခန်း ၁ (မူရင်း) ဖတ်မယ်",
    openInsideCover: "စာအုပ်အတွင်းကြည့်မယ်",
    activeTab: "ဖတ်နေဆဲ",
    archivedTab: "သိမ်းထားပြီး",
    searchPlaceholder: "စာအုပ်အမည် သို့မဟုတ် စာရေးသူ ရှာရန်...",
    emptyShelfTitle: "သင့်စာအုပ်စင်မှာ စာအုပ်အသစ်များ ထည့်သွင်းနိုင်ပါပြီ",
    emptyShelfDesc:
      "DRM-free EPUB သို့မဟုတ် Digital PDF စာအုပ်တစ်အုပ် တင်လိုက်ရုံနဲ့ Gemini Web မှတစ်ဆင့် သဘာဝကျတဲ့ မြန်မာဘာသာပြန်နဲ့ ဖတ်ရှုနိုင်ပါမယ်။",
    emptyArchivedDesc: "သိမ်းထားသော စာအုပ် မရှိသေးပါ။",
    chaptersReady: (ready: number, total: number) =>
      ready > 0
        ? `${ready}/${total} အခန်း ပြီး`
        : `${total} အခန်း · မူရင်းဖတ်ရန်`,
    backToShelf: "စာအုပ်စင်",
    backToBook: "မာတိကာ",
    chaptersTab: "မာတိကာ",
    glossaryTab: "ဝေါဟာရ",
    notesTab: "မှတ်ချက်များ",
    manageTab: "စီမံရန်",
    copyGeminiPrompt: "Prompt ကူးမယ်",
    copiedPrompt: "ကူးပြီးပါပြီ",
    openGemini: "Gemini ဖွင့်မယ်",
    startTranslationPrompt: "Gemini နဲ့ ဘာသာပြန်စတင်မယ်",
    nextTranslationPrompt: (ch: number) => `အခန်း ${ch} Prompt ကူးမယ်`,
    statusReady: "အဆင်သင့်",
    statusRead: "ဖတ်ပြီး",
    statusInProgress: "ပြန်ဆိုနေဆဲ",
    statusSkipped: "ကျော်ထား",
    statusUnread: "မူရင်း",
    minutesShort: (min: number) => `${min} မိနစ်`,
    wordsShort: (words: number) => `${words.toLocaleString()} စကားလုံး`,
    recapHeading: "အခန်းအနှစ်ချုပ်နှင့် အဓိကအချက် (၃) ချက်",
    markReadBtn: "ဖတ်ပြီးပြီ — မှတ်တမ်းတင်မယ်",
    markedReadDone: "ဖတ်ပြီးကြောင်း မှတ်တမ်းတင်ပြီး",
    prevChapter: "ယခင်အခန်း",
    nextChapter: "နောက်အခန်း",
    offlineSaved: "Offline သိမ်းပြီး",
    untranslatedBannerTitle: "ဤအခန်းကို မြန်မာဘာသာ မပြန်ရသေးပါ",
    untranslatedBannerBody:
      "မူရင်း English စာသားကို တန်းဖတ်နိုင်သလို Gemini Web ဖြင့် ဘာသာပြန်ရန် Prompt ကို ကူးယူနိုင်ပါသည်။",
    storageTitle: "ဆက်တင်နှင့် သိမ်းဆည်းမှု",
    dbUsage: "Database အသုံးပြုမှု",
    objectUsage: "ဖိုင်နှင့် ပုံများ",
    rawSlots: "စာအုပ်အစိမ်း နေရာ",
    pruneBtn: "ပြီးစီးပြီးဖိုင်များ ရှင်းလင်းမယ်",
    pruningBtn: "ရှင်းလင်းနေပါသည်...",
    languageLabel: "မျက်နှာပြင် ဘာသာစကား",
    themeLabel: "စာဖတ်မျက်နှာ အရောင်",
    signOutBtn: "အကောင့်မှ ထွက်မယ်",
    signingOutBtn: "Cache ရှင်းပြီး ထွက်နေပါသည်...",
    archiveBookBtn: "စာအုပ်ကို သိမ်းဆည်းမည် (Archive)",
    unarchiveBookBtn: "ဖတ်နေဆဲစင်သို့ ပြန်တင်မည်",
    releaseSourceBtn: "မူရင်း EPUB/PDF ဖိုင် ဖယ်ရှားမယ်",
    deleteBookBtn: "စာအုပ်တစ်အုပ်လုံး ဖျက်မယ်",
    deleteConfirmBtn: "သေချာပါသည် — အပြီးဖျက်မယ်",
    cancelBtn: "မလုပ်တော့ပါ",
    uploadTitle: "စာအုပ်အသစ် တင်မယ်",
    uploadDesc:
      "DRM-free EPUB သို့မဟုတ် Digital PDF ဖိုင် (အများဆုံး 40 MB) ကို ရွေးချယ်ပါ။",
    registerModern: "ခေတ်ပေါ်စကားပြေ (Modern)",
    registerModernHint: "နည်းပညာ၊ စီးပွားရေးနှင့် ယနေ့ခေတ်စာအုပ်များအတွက်",
    registerLiterary: "စာပေဟန် (Literary)",
    registerLiteraryHint: "ဝတ္ထုကြီးများ၊ သမိုင်းနှင့် ဒဿနစာပေများအတွက်",
    uploadingLabel: "တင်နေပါသည်...",
    processingLabel: "စာအုပ်အခန်းများ ခွဲခြမ်းစိတ်ဖြာနေပါသည်...",
    chooseFileBtn: "EPUB သို့မဟုတ် PDF ဖိုင်ရွေးမယ်",
    geminiSetupTitle: "Gemini Web ချိတ်ဆက်ရန်",
    geminiSetupDesc:
      "အောက်ပါ အဆင့် ၃ ဆင့်ဖြင့် သင့်ကိုယ်ပိုင် Gemini Web နဲ့ ချိတ်ဆက်အသုံးပြုနိုင်ပါတယ်။",
    geminiStep1: "Gemini Web → Settings → Connectors ထဲမှာ MCP URL ကို ထည့်ပါ။",
    geminiStep2: "ဖိတ်ကြားခံထားရတဲ့ Google အကောင့်နဲ့ ဝင်ပြီး ခွင့်ပြုပါ။",
    geminiStep3: "Skill (.zip) ကို ဒေါင်းပြီး Gemini ထဲ Custom Skill အဖြစ် ထည့်ပါ။",
    downloadSkillZip: "Skill (.zip) ဒေါင်းမယ်",
    copyMcpUrl: "URL ကူးမယ်",
    copiedMcpUrl: "ကူးပြီး",
    invitesTitle: "ဖိတ်ကြားထားသော မိတ်ဆွေများ",
    invitesSubtitle: "Super Admin + မိတ်ဆွေ ၂ ဦး (စုစုပေါင်း အများဆုံး ၃ ဦး)",
    inviteEmailPlaceholder: "friend@gmail.com",
    inviteLabelPlaceholder: "အမည် (မထည့်လည်းရ)",
    inviteAddBtn: "ဖိတ်ကြားမယ်",
    inviteLimitReached: "မိတ်ဆွေ ၂ ဦး ပြည့်သွားပါပြီ (စုစုပေါင်း ၃ ဦး အများဆုံး)။",
    copyFriendInviteBtn: "မိတ်ဆွေထံပို့ရန် လမ်းညွှန်ကူးမယ်",
    copiedFriendInviteBtn: "လမ်းညွှန်ကူးပြီးပါပြီ",
    adminBadge: "Super Admin",
    noteModeLabel: "Highlight",
    noteModeHint: "ပြင်ချင်တဲ့ စကားလုံးကို တစ်ချက်တို့ပါ",
    noteModeExtendHint: "စာစုရွေးချင်ရင် အဆုံးစကားလုံးကို ထပ်တို့ပါ — ဒါမှမဟုတ် မှတ်ချက်ထည့်ပါ",
    noteModeDone: "ပြီးပြီ",
    addNoteAction: "မှတ်ချက်ထည့်",
    needsSetupShort: "Setup လိုသေး",
  },
  en: {
    brand: "Sar Oak Sin",
    brandSub: "စာအုပ်စင်",
    uploadBtn: "Add Book",
    uploadFirstBtn: "Upload Your First Book",
    settingsTooltip: "Settings & Storage",
    currentlyReading: "Currently Reading",
    continueChapter: (ch: number) => `Continue Chapter ${ch}`,
    readOriginalFirstChapter: "Read Chapter 1 (Original)",
    openInsideCover: "Open Book Details",
    activeTab: "Active",
    archivedTab: "Archived",
    searchPlaceholder: "Search title or author...",
    emptyShelfTitle: "Your bookshelf is ready for its first book",
    emptyShelfDesc:
      "Upload any DRM-free EPUB or Digital PDF up to 40 MB, then translate seamlessly with Gemini Web or start reading immediately.",
    emptyArchivedDesc: "No archived books yet.",
    chaptersReady: (ready: number, total: number) =>
      ready > 0 ? `${ready}/${total} ready` : `${total} chapters · original`,
    backToShelf: "Bookshelf",
    backToBook: "Contents",
    chaptersTab: "Chapters",
    glossaryTab: "Glossary",
    notesTab: "Notes",
    manageTab: "Manage",
    copyGeminiPrompt: "Copy Prompt",
    copiedPrompt: "Copied",
    openGemini: "Open Gemini",
    startTranslationPrompt: "Translate with Gemini",
    nextTranslationPrompt: (ch: number) => `Copy Ch. ${ch} Prompt`,
    statusReady: "Ready",
    statusRead: "Read",
    statusInProgress: "Translating",
    statusSkipped: "Skipped",
    statusUnread: "Original",
    minutesShort: (min: number) => `${min} min`,
    wordsShort: (words: number) => `${words.toLocaleString()} words`,
    recapHeading: "Chapter Recap & 3 Takeaways",
    markReadBtn: "Finish Chapter & Save Progress",
    markedReadDone: "Saved Reading Progress",
    prevChapter: "Previous",
    nextChapter: "Next",
    offlineSaved: "Saved Offline",
    untranslatedBannerTitle: "Not yet translated to Burmese",
    untranslatedBannerBody:
      "You can read the original English text right away, or copy a 1-tap prompt to translate this chapter with Gemini Web.",
    storageTitle: "Settings & Storage",
    dbUsage: "Database Storage",
    objectUsage: "Files & Diagrams",
    rawSlots: "Raw Book Slots",
    pruneBtn: "Free Space (Prune Finished Sources)",
    pruningBtn: "Pruning...",
    languageLabel: "Interface Language",
    themeLabel: "Reading Paper Theme",
    signOutBtn: "Sign Out",
    signingOutBtn: "Clearing cache & signing out...",
    archiveBookBtn: "Archive Book",
    unarchiveBookBtn: "Restore to Active Shelf",
    releaseSourceBtn: "Release Raw EPUB/PDF File",
    deleteBookBtn: "Delete Book Permanently",
    deleteConfirmBtn: "Confirm Permanent Delete",
    cancelBtn: "Cancel",
    uploadTitle: "Add a Book",
    uploadDesc: "Select a DRM-free EPUB or Digital PDF file (up to 40 MB).",
    registerModern: "Modern Spoken-Polite",
    registerModernHint: "Best for non-fiction, tech, business, and contemporary prose",
    registerLiterary: "Literary Classic",
    registerLiteraryHint: "Best for classic novels, history, and philosophy",
    uploadingLabel: "Uploading...",
    processingLabel: "Inspecting chapters and cover...",
    chooseFileBtn: "Choose EPUB or PDF File",
    geminiSetupTitle: "Connect Gemini Web",
    geminiSetupDesc:
      "Follow these 3 quick steps to connect your own Gemini Web account.",
    geminiStep1: "In Gemini Web → Settings → Connectors, add the MCP URL.",
    geminiStep2: "Sign in with your invited Google account and approve access.",
    geminiStep3: "Download the Skill (.zip) and import it as a Custom Skill.",
    downloadSkillZip: "Download Skill (.zip)",
    copyMcpUrl: "Copy URL",
    copiedMcpUrl: "Copied",
    invitesTitle: "Invited Friends",
    invitesSubtitle: "Super Admin + up to 2 friends (3 people max)",
    inviteEmailPlaceholder: "friend@gmail.com",
    inviteLabelPlaceholder: "Name (optional)",
    inviteAddBtn: "Invite",
    inviteLimitReached: "Both friend slots are full (3 users max including Super Admin).",
    copyFriendInviteBtn: "Copy Friend Setup Guide",
    copiedFriendInviteBtn: "Copied Invite Guide",
    adminBadge: "Super Admin",
    noteModeLabel: "Highlight",
    noteModeHint: "Tap a word to highlight",
    noteModeExtendHint: "Tap an end word to extend, or add a note",
    noteModeDone: "Done",
    addNoteAction: "Add Note",
    needsSetupShort: "Needs setup",
  },
} as const;

export type UiDictionary = (typeof UI_STRINGS)[UiLang];

interface UiLangContextValue {
  lang: UiLang;
  setLang: (next: UiLang) => void;
  t: (typeof UI_STRINGS)[UiLang];
}

const langListeners = new Set<() => void>();

function readClientLang(): UiLang {
  if (typeof window === "undefined") return "my";
  try {
    const stored = window.localStorage.getItem("saroak-lang");
    if (stored === "en" || stored === "my") return stored;
  } catch {
    // ignore
  }
  return "my";
}

function subscribeLang(listener: () => void): () => void {
  langListeners.add(listener);
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === null || ev.key === "saroak-lang") {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    langListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const UiLangContext = createContext<UiLangContextValue>({
  lang: "my",
  setLang: () => undefined,
  t: UI_STRINGS.my,
});

export function UiLangProvider({ children }: { children: React.ReactNode }) {
  const lang = useSyncExternalStore<UiLang>(subscribeLang, readClientLang, () => "my");

  useEffect(() => {
    try {
      document.documentElement.lang = lang;
    } catch {
      // ignore
    }
  }, [lang]);

  const setLang = useCallback((next: UiLang) => {
    try {
      window.localStorage.setItem("saroak-lang", next);
      document.documentElement.lang = next;
    } catch {
      // ignore
    }
    for (const listener of langListeners) {
      listener();
    }
  }, []);

  const value: UiLangContextValue = {
    lang,
    setLang,
    t: UI_STRINGS[lang],
  };

  return React.createElement(UiLangContext.Provider, { value }, children);
}

export function useUiLang() {
  return useContext(UiLangContext);
}
