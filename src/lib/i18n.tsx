"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

export type Language = "ru" | "en" | "zh" | "ko";
const translations = {
  ru: {
    overview:"Обзор", lectures:"Мои лекции", flashcards:"Карточки", tests:"Тесты",
    menu:"МЕНЮ", studySpace:"ТВОЁ ПРОСТРАНСТВО ДЛЯ УЧЁБЫ", learnAtYourPace:"Учись в своём темпе",
    allMaterials:"Все загруженные материалы, конспекты и задания собраны в одном месте.",
    learningSpace:"Среда обучения", welcome:"Добро пожаловать!", latestMaterials:"Последние материалы",
    search:"Поиск материалов", loadingMaterials:"Загружаем ваши материалы...", empty:"Пока здесь пусто",
    uploadHint:"Загрузите лекцию — после обработки она появится здесь.", open:"Открыть материал",
    addLecture:"Добавить лекцию", uploadDescription:"Загрузите документ — StudyFlow подготовит конспект, карточки и тест.",
    chooseFile:"Выберите файл или перетащите сюда", formats:"DOCX, PDF, PPTX, TXT · до 100 МБ",
    upload:"Загрузить лекцию", processing:"Обработка...", logout:"Выйти", refresh:"Обновить",
    ready:"Готово", processingStatus:"Обработка", notes:"Конспект", cardsMaterials:"Материалы с карточками",
    quizMaterials:"Материалы с тестами", generated:"Готово! Материал появился в разделе «Мои лекции».",
    uploading:"Загружаем документ...", saving:"Сохраняем конспект, карточки и тест...",
    tooLarge:"Документ слишком большой для текущего режима обработки.", uploadError:"Не удалось обработать документ.",
    back:"Все материалы", studyMaterials:"Материалы для подготовки к экзамену", question:"Вопрос", answer:"Ответ",
    flip:"Нажмите, чтобы перевернуть", previous:"Назад", next:"Следующая", repeat:"Повторение",
    noSummary:"Конспект для этой лекции не найден.", noCards:"Карточек пока нет.", noQuiz:"Тест пока недоступен.",
    knowledgeCheck:"Проверка знаний", answered:"отвечено", checkAnswers:"Проверить ответы",
    explanation:"Пояснение", score:"Результат", retry:"Пройти ещё раз", openError:"Не удалось открыть материал",
    notFound:"Материал не найден", openLoading:"Открываем материал...", email:"Электронная почта",
    password:"Пароль", login:"Вход", register:"Регистрация", welcomeBack:"С возвращением!",
    createAccount:"Создать аккаунт", loginDescription:"Войдите, чтобы продолжить обучение.",
    registerDescription:"Зарегистрируйтесь, чтобы сохранять свои материалы.", wait:"Подождите...",
    signIn:"Войти", create:"Создать аккаунт", resend:"Отправить письмо повторно",
    emailPlaceholder:"example@email.com", passwordPlaceholder:"Минимум 8 символов",
    confirmEmail:"Аккаунт создан. Проверьте почту и подтвердите регистрацию.",
    emailRequired:"Сначала введите электронную почту.", emailSent:"Письмо отправлено повторно. Проверьте почту.",
    account:"Аккаунт", settings:"Настройки", accountDetails:"Данные аккаунта", signedInAs:"Вы вошли как", studyProgress:"Прогресс обучения", cardsProgress:"Карточки изучены", readingProgress:"Прочтение лекций", quizProgress:"Результаты тестов", completedLectures:"Лекций дочитано", quizAttempts:"Попыток теста", averageScore:"Средний результат", deleteLecture:"Удалить лекцию", deleteConfirm:"Удалить эту лекцию и все связанные учебные материалы? Это действие нельзя отменить.", deleteError:"Не удалось удалить лекцию.", noProgress:"Начните заниматься, и здесь появится ваш прогресс.", appearanceLanguage:"Язык интерфейса", accountDescription:"Информация о вашей учётной записи.", settingsDescription:"Настройки приложения и языка интерфейса.", footer:"StudyFlow · Учись осознанно, запоминай надолго.", language:"Язык"
  },
  en: {
    overview:"Overview", lectures:"My lectures", flashcards:"Flashcards", tests:"Quizzes",
    menu:"MENU", studySpace:"YOUR STUDY SPACE", learnAtYourPace:"Learn at your own pace",
    allMaterials:"Your uploaded materials, notes, and exercises in one place.",
    learningSpace:"Learning space", welcome:"Welcome!", latestMaterials:"Recent materials",
    search:"Search materials", loadingMaterials:"Loading your materials...", empty:"Nothing here yet",
    uploadHint:"Upload a lecture — it will appear here after processing.", open:"Open material",
    addLecture:"Add a lecture", uploadDescription:"Upload a document — StudyFlow will create notes, flashcards, and a quiz.",
    chooseFile:"Choose a file or drag it here", formats:"DOCX, PDF, PPTX, TXT · up to 100 MB",
    upload:"Upload lecture", processing:"Processing...", logout:"Log out", refresh:"Refresh",
    ready:"Ready", processingStatus:"Processing", notes:"Notes", cardsMaterials:"Materials with flashcards",
    quizMaterials:"Materials with quizzes", generated:"Done! Your material is now in My lectures.",
    uploading:"Uploading document...", saving:"Saving notes, flashcards, and quiz...",
    tooLarge:"This document is too large for the current processing mode.", uploadError:"Could not process the document.",
    back:"All materials", studyMaterials:"Study materials", question:"Question", answer:"Answer",
    flip:"Click to flip", previous:"Previous", next:"Next", repeat:"Review",
    noSummary:"No notes were found for this lecture.", noCards:"No flashcards yet.", noQuiz:"Quiz is not available yet.",
    knowledgeCheck:"Knowledge check", answered:"answered", checkAnswers:"Check answers",
    explanation:"Explanation", score:"Score", retry:"Try again", openError:"Could not open material",
    notFound:"Material not found", openLoading:"Opening material...", email:"Email",
    password:"Password", login:"Log in", register:"Sign up", welcomeBack:"Welcome back!",
    createAccount:"Create an account", loginDescription:"Log in to continue learning.",
    registerDescription:"Create an account to save your materials.", wait:"Please wait...",
    signIn:"Log in", create:"Create account", resend:"Resend confirmation email",
    emailPlaceholder:"example@email.com", passwordPlaceholder:"At least 8 characters",
    confirmEmail:"Account created. Check your email to confirm your registration.",
    emailRequired:"Enter your email address first.", emailSent:"Email sent again. Check your inbox.",
    account:"Account", settings:"Settings", accountDetails:"Account details", signedInAs:"Signed in as", studyProgress:"Study progress", cardsProgress:"Flashcards studied", readingProgress:"Lecture reading", quizProgress:"Quiz results", completedLectures:"Lectures completed", quizAttempts:"Quiz attempts", averageScore:"Average score", deleteLecture:"Delete lecture", deleteConfirm:"Delete this lecture and all related study materials? This cannot be undone.", deleteError:"Could not delete the lecture.", noProgress:"Start studying and your progress will appear here.", appearanceLanguage:"Interface language", accountDescription:"Information about your account.", settingsDescription:"Application and interface language settings.", footer:"StudyFlow · Learn with focus. Remember for longer.", language:"Language"
  },
  zh: {
    overview:"概览", lectures:"我的课程", flashcards:"记忆卡", tests:"测验",
    menu:"菜单", studySpace:"你的学习空间", learnAtYourPace:"按照自己的节奏学习",
    allMaterials:"上传的资料、笔记和练习都集中在这里。",
    learningSpace:"学习空间", welcome:"欢迎！", latestMaterials:"最近的学习资料",
    search:"搜索资料", loadingMaterials:"正在加载资料...", empty:"这里还没有内容",
    uploadHint:"上传课程资料，处理完成后会显示在这里。", open:"打开资料",
    addLecture:"添加课程", uploadDescription:"上传文档，StudyFlow 将生成笔记、记忆卡和测验。",
    chooseFile:"选择文件或拖放到此处", formats:"DOCX、PDF、PPTX、TXT · 最大 100 MB",
    upload:"上传课程", processing:"处理中...", logout:"退出", refresh:"刷新",
    ready:"已完成", processingStatus:"处理中", notes:"笔记", cardsMaterials:"含记忆卡的资料",
    quizMaterials:"含测验的资料", generated:"完成！资料已添加到“我的课程”。",
    uploading:"正在上传文档...", saving:"正在保存笔记、记忆卡和测验...",
    tooLarge:"文档对于当前处理模式来说太大。", uploadError:"无法处理该文档。",
    back:"所有资料", studyMaterials:"学习资料", question:"问题", answer:"答案",
    flip:"点击翻面", previous:"上一张", next:"下一张", repeat:"复习",
    noSummary:"未找到这份课程的笔记。", noCards:"暂时没有记忆卡。", noQuiz:"测验暂不可用。",
    knowledgeCheck:"知识检测", answered:"已回答", checkAnswers:"检查答案",
    explanation:"解析", score:"成绩", retry:"再试一次", openError:"无法打开资料",
    notFound:"未找到资料", openLoading:"正在打开资料...", email:"电子邮箱",
    password:"密码", login:"登录", register:"注册", welcomeBack:"欢迎回来！",
    createAccount:"创建账户", loginDescription:"登录以继续学习。",
    registerDescription:"注册账户以保存学习资料。", wait:"请稍候...",
    signIn:"登录", create:"创建账户", resend:"重新发送确认邮件",
    emailPlaceholder:"example@email.com", passwordPlaceholder:"至少 8 个字符",
    confirmEmail:"账户已创建。请检查邮箱并确认注册。",
    emailRequired:"请先输入电子邮箱。", emailSent:"邮件已重新发送，请检查邮箱。",
    account:"账户", settings:"设置", accountDetails:"账户信息", signedInAs:"当前登录账户", studyProgress:"学习进度", cardsProgress:"已学习记忆卡", readingProgress:"课程阅读", quizProgress:"测验结果", completedLectures:"已完成课程", quizAttempts:"测验次数", averageScore:"平均成绩", deleteLecture:"删除课程", deleteConfirm:"确定删除此课程及其所有学习资料吗？此操作无法撤销。", deleteError:"无法删除课程。", noProgress:"开始学习后，进度将在这里显示。", appearanceLanguage:"界面语言", accountDescription:"您的账户信息。", settingsDescription:"应用和界面语言设置。", footer:"StudyFlow · 专注学习，持久记忆。", language:"语言"
  },
  ko: {
    overview:"개요", lectures:"내 강의", flashcards:"플래시카드", tests:"퀴즈",
    menu:"메뉴", studySpace:"나만의 학습 공간", learnAtYourPace:"나만의 속도로 학습하세요",
    allMaterials:"업로드한 자료, 요약 노트와 연습 문제를 한곳에서 확인하세요.",
    learningSpace:"학습 공간", welcome:"환영합니다!", latestMaterials:"최근 학습 자료",
    search:"자료 검색", loadingMaterials:"자료를 불러오는 중...", empty:"아직 자료가 없습니다",
    uploadHint:"강의 자료를 업로드하면 처리 후 여기에 표시됩니다.", open:"자료 열기",
    addLecture:"강의 추가", uploadDescription:"문서를 업로드하면 StudyFlow가 요약, 플래시카드, 퀴즈를 만듭니다.",
    chooseFile:"파일을 선택하거나 여기에 끌어다 놓으세요", formats:"DOCX, PDF, PPTX, TXT · 최대 100MB",
    upload:"강의 업로드", processing:"처리 중...", logout:"로그아웃", refresh:"새로고침",
    ready:"완료", processingStatus:"처리 중", notes:"요약 노트", cardsMaterials:"플래시카드 자료",
    quizMaterials:"퀴즈 자료", generated:"완료! 자료가 '내 강의'에 추가되었습니다.",
    uploading:"문서를 업로드하는 중...", saving:"요약 노트, 플래시카드 및 퀴즈 저장 중...",
    tooLarge:"현재 처리 방식에 비해 문서가 너무 큽니다.", uploadError:"문서를 처리하지 못했습니다.",
    back:"전체 자료", studyMaterials:"시험 준비 자료", question:"질문", answer:"답변",
    flip:"카드를 눌러 뒤집기", previous:"이전", next:"다음", repeat:"복습",
    noSummary:"이 강의의 요약 노트를 찾을 수 없습니다.", noCards:"아직 플래시카드가 없습니다.", noQuiz:"퀴즈를 아직 사용할 수 없습니다.",
    knowledgeCheck:"지식 확인", answered:"답변 완료", checkAnswers:"정답 확인",
    explanation:"해설", score:"결과", retry:"다시 풀기", openError:"자료를 열 수 없습니다",
    notFound:"자료를 찾을 수 없습니다", openLoading:"자료를 여는 중...", email:"이메일",
    password:"비밀번호", login:"로그인", register:"회원가입", welcomeBack:"다시 오신 것을 환영합니다!",
    createAccount:"계정 만들기", loginDescription:"학습을 계속하려면 로그인하세요.",
    registerDescription:"학습 자료를 저장하려면 가입하세요.", wait:"잠시 기다려 주세요...",
    signIn:"로그인", create:"계정 만들기", resend:"확인 이메일 다시 보내기",
    emailPlaceholder:"example@email.com", passwordPlaceholder:"8자 이상",
    confirmEmail:"계정이 생성되었습니다. 이메일을 확인하고 가입을 완료하세요.",
    emailRequired:"먼저 이메일 주소를 입력하세요.", emailSent:"이메일을 다시 보냈습니다. 받은 편지함을 확인하세요.",
    account:"계정", settings:"설정", accountDetails:"계정 정보", signedInAs:"로그인 계정", studyProgress:"학습 진행 상황", cardsProgress:"학습한 플래시카드", readingProgress:"강의 읽기", quizProgress:"퀴즈 결과", completedLectures:"완료한 강의", quizAttempts:"퀴즈 시도 횟수", averageScore:"평균 점수", deleteLecture:"강의 삭제", deleteConfirm:"이 강의와 관련 학습 자료를 모두 삭제할까요? 이 작업은 취소할 수 없습니다.", deleteError:"강의를 삭제하지 못했습니다.", noProgress:"학습을 시작하면 진행 상황이 여기에 표시됩니다.", appearanceLanguage:"인터페이스 언어", accountDescription:"계정 정보입니다.", settingsDescription:"앱 및 인터페이스 언어 설정입니다.", footer:"StudyFlow · 집중해서 배우고 오래 기억하세요.", language:"언어"
  }
} as const;

type Key = keyof typeof translations.ru;
const LanguageContext = createContext<{language:Language;setLanguage:(language:Language)=>void;t:(key:Key)=>string}>({
  language:"ru",setLanguage:()=>{},t:(key)=>translations.ru[key]
});

export function LanguageProvider({children}:{children:React.ReactNode}) {
  const [language,setLanguageState]=useState<Language>("ru");
  useEffect(()=>{
    const saved=localStorage.getItem("studyflow-language") as Language|null;
    if(saved && ["ru","en","zh","ko"].includes(saved)) setLanguageState(saved);
  },[]);
  const setLanguage=(next:Language)=>{
    setLanguageState(next);
    localStorage.setItem("studyflow-language",next);
    document.documentElement.lang=next==="zh"?"zh-CN":next;
  };
  useEffect(()=>{document.documentElement.lang=language==="zh"?"zh-CN":language;},[language]);
  const value=useMemo(()=>({language,setLanguage,t:(key:Key)=>translations[language][key]||translations.ru[key]}),[language]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n(){return useContext(LanguageContext);}

export function LanguageSwitcher(){
  const {language,setLanguage,t}=useI18n();
  return <label className="language-switcher" title={t("language")}>
    <span aria-hidden="true">🌐</span>
    <select aria-label={t("language")} value={language} onChange={e=>setLanguage(e.target.value as Language)}>
      <option value="ru">Русский</option>
      <option value="en">English</option>
      <option value="zh">中文</option>
      <option value="ko">한국어</option>
    </select>
  </label>;
}
