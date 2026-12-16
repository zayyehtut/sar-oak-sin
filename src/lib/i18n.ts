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
    settingsTooltip: "သိမ်းဆည်းမှုနှင့် အပြင်အဆင်",
    currentlyReading: "လက်ရှိ ဖတ်နေသော စာအုပ်",
    continueChapter: (ch: number) => `အခန်း ${ch} ဆက်ဖတ်မယ်`,
    readOriginalFirstChapter: "အခန်း ၁ (မူရင်း English) ဖတ်မယ်",
    openInsideCover: "စာအုပ်အတွင်းဖွင့်မယ်",
    activeTab: "ဖတ်နေဆဲ",
    archivedTab: "သိမ်းထားပြီး",
    searchPlaceholder: "စာအုပ်အမည် သို့မဟုတ် စာရေးသူ ရှာရန်...",
    emptyShelfTitle: "သင့်စာအုပ်စင်မှာ စာအုပ်အသစ်များ ထည့်သွင်းနိုင်ပါပြီ",
    emptyShelfDesc:
      "DRM-free EPUB သို့မဟုတ် Digital PDF စာအုပ်တစ်အုပ် တင်လိုက်ရုံနဲ့ Gemini Web မှတစ်ဆင့် သဘာဝကျတဲ့ မြန်မာဘာသာပြန်နဲ့ ဖတ်ရှုနိုင်ပါမယ်။",
    emptyArchivedDesc: "သိမ်းထားသော စာအုပ် မရှိသေးပါ။",
    chaptersReady: (ready: number, total: number) =>
      ready > 0 ? `${ready}/${total} အခန်း အဆင်သင့်` : `${total} အခန်း · မူရင်းဖတ်ရန်`,
    backToShelf: "စာအုပ်စင်",
    backToBook: "မာတိကာ",
    chaptersTab: "မာတိကာ",
    glossaryTab: "ဝေါဟာရစာရင်း",
    manageTab: "စီမံရန်",
    copyGeminiPrompt: "Gemini Prompt ကူးမယ်",
    copiedPrompt: "ကူးပြီးပါပြီ ✓",
    openGemini: "Gemini ဖွင့်မယ်",
    startTranslationPrompt: "Gemini နဲ့ ဘာသာပြန်စတင်မယ်",
    nextTranslationPrompt: (ch: number) => `အခန်း ${ch} ဘာသာပြန်ရန် Prompt ကူးမယ်`,
    statusReady: "ဖတ်ရန်အဆင်သင့်",
    statusRead: "ဖတ်ပြီး",
    statusInProgress: "ဘာသာပြန်နေဆဲ",
    statusSkipped: "ကျော်ထား",
    statusUnread: "မူရင်း English",
    minutesShort: (min: number) => `${min} မိနစ်`,
    wordsShort: (words: number) => `${words.toLocaleString()} စကားလုံး`,
    recapHeading: "အခန်းအနှစ်ချုပ်နှင့် အဓိကအချက် (၃) ချက်",
    markReadBtn: "ဖတ်ပြီးပြီ — စာအုပ်ပြန်သိမ်းမယ်",
    markedReadDone: "ဖတ်ပြီးကြောင်း မှတ်တမ်းတင်ပြီး ✓",
    prevChapter: "ယခင်အခန်း",
    nextChapter: "နောက်အခန်း",
    offlineSaved: "Offline သိမ်းပြီး",
    untranslatedBannerTitle: "ဤအခန်းကို မြန်မာဘာသာ မပြန်ရသေးပါ",
    untranslatedBannerBody:
      "လက်ရှိတွင် မူရင်း English စာသားကို တန်းဖတ်နိုင်သလို Gemini Web ဖြင့် မြန်မာဘာသာပြန်ရန် ခလုတ်တစ်ချက်တည်းဖြင့် စတင်နိုင်ပါသည်။",
    storageTitle: "သိမ်းဆည်းမှုနှင့် အပြင်အဆင်",
    dbUsage: "Database အသုံးပြုမှု",
    objectUsage: "ဖိုင်နှင့် ပုံများ (S3/Local)",
    rawSlots: "စာအုပ်အစိမ်း နေရာ",
    pruneBtn: "ပြီးစီးပြီးဖိုင်များ ရှင်းလင်းမယ်",
    pruningBtn: "ရှင်းလင်းနေပါသည်...",
    languageLabel: "မျက်နှာပြင် ဘာသာစကား",
    themeLabel: "စာဖတ်မျက်နှာ အရောင်",
    signOutBtn: "အကောင့်မှ ထွက်မယ်",
    signingOutBtn: "Cache ရှင်းပြီး ထွက်နေပါသည်...",
    archiveBookBtn: "စာအုပ်ကို သိမ်းဆည်းမည် (Archive)",
    releaseSourceBtn: "မူရင်း EPUB/PDF ဖိုင် ဖယ်ရှားမယ်",
    deleteBookBtn: "စာအုပ်တစ်အုပ်လုံး ဖျက်မယ်",
    deleteConfirmBtn: "သေချာပါသည် — အပြီးဖျက်မယ်",
    cancelBtn: "မလုပ်တော့ပါ",
    uploadTitle: "စာအုပ်အသစ် တင်မယ်",
    uploadDesc:
      "DRM-free EPUB သို့မဟုတ် Digital PDF ဖိုင် (အများဆုံး 40 MB) ကို ရွေးချယ်ပါ။",
    registerModern: "ခေတ်ပေါ်စကားပြေ (Modern Spoken-Polite)",
    registerModernHint: "နည်းပညာ၊ စီးပွားရေးနှင့် ယနေ့ခေတ်စာအုပ်များအတွက် သင့်တော်သည်",
    registerLiterary: "စာပေဟန် (Literary Classic)",
    registerLiteraryHint: "ဝတ္ထုကြီးများ၊ သမိုင်းနှင့် ဒဿနစာပေများအတွက် သင့်တော်သည်",
    uploadingLabel: "တင်နေပါသည်...",
    processingLabel: "စာအုပ်အခန်းများ ခွဲခြမ်းစိတ်ဖြာနေပါသည်...",
    chooseFileBtn: "EPUB သို့မဟုတ် PDF ဖိုင်ရွေးမယ်",
    geminiSetupTitle: "Gemini Web ချိတ်ဆက်ရန် (Skill & MCP)",
    geminiSetupDesc:
      "Gemini မှာ စာအုပ်ဘာသာပြန်သုံးဖို့ Skill ဖိုင် (.zip) ဒေါင်းပြီး MCP URL ကို Custom Connector မှာ ထည့်ပါ။",
    downloadSkillZip: "Gemini Skill (.zip) ဒေါင်းမယ်",
    copyMcpUrl: "MCP URL ကူးမယ်",
    copiedMcpUrl: "URL ကူးပြီးပါပြီ ✓",
  },
  en: {
    brand: "Sar Oak Sin",
    brandSub: "စာအုပ်စင်",
    uploadBtn: "Add Book",
    uploadFirstBtn: "Upload Your First Book",
    settingsTooltip: "Storage & Appearance",
    currentlyReading: "Currently Reading",
    continueChapter: (ch: number) => `Continue Chapter ${ch}`,
    readOriginalFirstChapter: "Read Chapter 1 (Original)",
    openInsideCover: "Open Inside Cover",
    activeTab: "Active",
    archivedTab: "Archived",
    searchPlaceholder: "Search title or author...",
    emptyShelfTitle: "Your bookshelf is ready for its first book",
    emptyShelfDesc:
      "Upload any DRM-free EPUB or Digital PDF up to 40 MB, then translate seamlessly with Gemini Web or start reading immediately.",
    emptyArchivedDesc: "No archived books yet.",
    chaptersReady: (ready: number, total: number) =>
      ready > 0 ? `${ready}/${total} chapters ready` : `${total} chapters · original ready`,
    backToShelf: "Bookshelf",
    backToBook: "Contents",
    chaptersTab: "Chapters",
    glossaryTab: "Glossary",
    manageTab: "Manage",
    copyGeminiPrompt: "Copy Gemini Prompt",
    copiedPrompt: "Copied ✓",
    openGemini: "Open Gemini",
    startTranslationPrompt: "Translate with Gemini",
    nextTranslationPrompt: (ch: number) => `Copy Prompt for Ch ${ch}`,
    statusReady: "Ready",
    statusRead: "Read",
    statusInProgress: "Translating",
    statusSkipped: "Skipped",
    statusUnread: "Original EN",
    minutesShort: (min: number) => `${min} min`,
    wordsShort: (words: number) => `${words.toLocaleString()} words`,
    recapHeading: "Chapter Recap & 3 Takeaways",
    markReadBtn: "Finish Chapter & Save Progress",
    markedReadDone: "Saved Reading Progress ✓",
    prevChapter: "Previous",
    nextChapter: "Next",
    offlineSaved: "Saved Offline",
    untranslatedBannerTitle: "Not yet translated to Burmese",
    untranslatedBannerBody:
      "You can read the original English text right away, or copy a 1-tap prompt to translate this chapter with Gemini Web.",
    storageTitle: "Storage & Preferences",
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
    releaseSourceBtn: "Release Raw EPUB/PDF File",
    deleteBookBtn: "Delete Book Permanently",
    deleteConfirmBtn: "Confirm Permanent Delete",
    cancelBtn: "Cancel",
    uploadTitle: "Upload a Book",
    uploadDesc: "Select a DRM-free EPUB or Digital PDF file (up to 40 MB).",
    registerModern: "Modern Spoken-Polite (ခေတ်ပေါ်စကားပြေ)",
    registerModernHint: "Best for non-fiction, tech, business, and contemporary essays",
    registerLiterary: "Literary Classic (စာပေဟန်)",
    registerLiteraryHint: "Best for classic novels, history, and philosophy",
    uploadingLabel: "Uploading...",
    processingLabel: "Inspecting chapters and cover...",
    chooseFileBtn: "Choose EPUB or PDF File",
    geminiSetupTitle: "Connect Gemini Web (Skill & MCP)",
    geminiSetupDesc:
      "Download the Skill ZIP for Gemini instructions and paste the MCP URL into your Custom Connector.",
    downloadSkillZip: "Download Skill (.zip)",
    copyMcpUrl: "Copy MCP URL",
    copiedMcpUrl: "URL Copied ✓",
  },
} as const;

export type UiDictionary = (typeof UI_STRINGS)["my"];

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
