/**
 * Pure-JS English-to-Indian Sign Language (ISL) SOV Grammar & Gloss Engine.
 * Mirrors the Python spaCy rules for zero-backend Vercel static deployment:
 *   - Multi-word idiom replacement
 *   - Synonym & inflection lemmatization
 *   - Time-first topic placement (TODAY, TOMORROW, NOW...)
 *   - Subject - Object - Verb (SOV) reordering
 *   - Sentence-final Negation & WH-question placement + NMM expressions
 *   - Out-of-vocabulary Two-Handed ISL Fingerspelling expansion (A-Z, 0-9)
 */
(function (global) {
  const MULTIWORD_MAP = [
    [/\bthank you very much\b/gi, "THANKYOU"],
    [/\bthanks a lot\b/gi, "THANKYOU"],
    [/\bthank you\b/gi, "THANKYOU"],
    [/\bexcuse me\b/gi, "EXCUSEME"],
    [/\btake care\b/gi, "SAFE"],
    [/\bno problem\b/gi, "OK"],
    [/\bhow much\b/gi, "MANY WHAT"],
    [/\bwhat time\b/gi, "TIME WHAT"],
    [/\bgood morning\b/gi, "GOOD MORNING"],
    [/\bgood night\b/gi, "GOOD NIGHT"],
    [/\bmy name is\b/gi, "MY NAME"],
    [/\bwhat is your name\b/gi, "YOUR NAME WHAT"],
    [/\bwhat's your name\b/gi, "YOUR NAME WHAT"],
    [/\bhow are you\b/gi, "YOU HOW"],
    [/\bnice to meet you\b/gi, "MEET YOU HAPPY"],
    [/\bsign language\b/gi, "SIGN LANGUAGE"],
    [/\bindian sign language\b/gi, "INDIAN SIGN LANGUAGE"],
  ];

  const SYNONYMS = {
    THANKYOU: "THANK-YOU",
    EXCUSEME: "EXCUSE-ME",
    HI: "HELLO",
    HEY: "HELLO",
    BYE: "GOODBYE",
    THANKS: "THANK-YOU",
    THANK: "THANK-YOU",
    MOM: "MOTHER",
    MUMMY: "MOTHER",
    MAMA: "MOTHER",
    DAD: "FATHER",
    PAPA: "FATHER",
    DADDY: "FATHER",
    BRO: "BROTHER",
    SIS: "SISTER",
    KID: "CHILD",
    KIDS: "CHILD",
    CHILDREN: "CHILD",
    BOY: "MAN",
    GIRL: "WOMAN",
    ME: "I",
    MINE: "MY",
    OUR: "WE",
    US: "WE",
    THEM: "THEY",
    THEIR: "THEY",
    HIM: "HE",
    HER: "SHE",
    GLAD: "HAPPY",
    JOY: "HAPPY",
    JOYFUL: "HAPPY",
    EXCITED: "HAPPY",
    HAPPILY: "HAPPY",
    UNHAPPY: "SAD",
    UPSET: "SAD",
    MAD: "ANGRY",
    SLEEPY: "TIRED",
    EXHAUSTED: "TIRED",
    ASSIST: "HELP",
    SUPPORT: "HELP",
    HELPING: "HELP",
    HURT: "PAIN",
    ACHE: "PAIN",
    ILL: "SICK",
    MEDS: "MEDICINE",
    PILL: "MEDICINE",
    PILLS: "MEDICINE",
    TABLET: "MEDICINE",
    CASH: "MONEY",
    RUPEE: "MONEY",
    RUPEES: "MONEY",
    RS: "MONEY",
    COST: "MONEY",
    PRICE: "MONEY",
    CELLPHONE: "PHONE",
    SMARTPHONE: "MOBILE",
    LAPTOP: "COMPUTER",
    PC: "COMPUTER",
    PURCHASE: "BUY",
    BUYING: "BUY",
    BOUGHT: "BUY",
    SELLING: "SELL",
    SOLD: "SELL",
    CALLING: "CALL",
    CALLED: "CALL",
    SENDING: "SEND",
    SENT: "SEND",
    BEGIN: "START",
    STARTING: "START",
    DONE: "FINISH",
    END: "FINISH",
    FINISHED: "FINISH",
    COMPLETE: "FINISH",
    TRYING: "TRY",
    TRIED: "TRY",
    PLAYING: "PLAY",
    PLAYED: "PLAY",
    SINGING: "SING",
    COOKING: "COOK",
    WASHING: "WASH",
    WALK: "GO",
    GOING: "GO",
    WENT: "GO",
    COMING: "COME",
    CAME: "COME",
    TRAVEL: "GO",
    ARRIVE: "COME",
    EATING: "EAT",
    ATE: "EAT",
    DRINKING: "DRINK",
    DRANK: "DRINK",
    SLEEPING: "SLEEP",
    SLEPT: "SLEEP",
    WORKING: "WORK",
    WORKED: "WORK",
    LEARNING: "LEARN",
    LEARNED: "LEARN",
    STUDYING: "STUDY",
    STUDIED: "STUDY",
    LOVING: "LOVE",
    LOVED: "LOVE",
    LIKING: "LIKE",
    LIKED: "LIKE",
    WANTING: "WANT",
    WANTED: "WANT",
    NEEDING: "NEED",
    NEEDED: "NEED",
    UNDERSTOOD: "UNDERSTAND",
    UNDERSTANDING: "UNDERSTAND",
    THINKING: "THINK",
    THOUGHT: "THINK",
    MEETING: "MEET",
    MET: "MEET",
    FRIENDS: "FRIEND",
    TEACHERS: "TEACHER",
    STUDENTS: "STUDENT",
    DOCTORS: "DOCTOR",
    MEAL: "FOOD",
    LUNCH: "FOOD",
    DINNER: "FOOD",
    BREAKFAST: "FOOD",
    HOUSE: "HOME",
    TALK: "SPEAK",
    TALKING: "SPEAK",
    SPEAKING: "SPEAK",
    SAY: "SPEAK",
    TELL: "SPEAK",
    LOOK: "SEE",
    WATCH: "SEE",
    SEEING: "SEE",
    LISTEN: "HEAR",
    HEARING: "HEAR",
    LARGE: "BIG",
    HUGE: "BIG",
    TINY: "SMALL",
    LITTLE: "SMALL",
    COLLEGE: "SCHOOL",
    CLASS: "SCHOOL",
    UNIVERSITY: "SCHOOL",
    APOLOGIZE: "SORRY",
    CONGRATS: "CONGRATULATIONS",
    QUICK: "FAST",
    QUICKLY: "FAST",
    SIMPLE: "EASY",
    DIFFICULT: "HARD",
    TOILET: "BATHROOM",
    RESTROOM: "BATHROOM",
    WASHROOM: "BATHROOM",
    NEVER: "NOT",
    CANNOT: "NOT",
    CANT: "NOT",
    WONT: "NOT",
    DONT: "NOT",
    DOESNT: "NOT",
    DIDNT: "NOT",
    ISNT: "NOT",
    ARENT: "NOT",
    FINE: "GOOD",
    GREAT: "GOOD",
    NICE: "GOOD",
    WELL: "GOOD",
    TEN: "10",
    HUNDRED: "100",
    THOUSAND: "1000",
  };

  const DROP_WORDS = new Set([
    "A", "AN", "THE", "BE", "AM", "IS", "ARE", "WAS", "WERE", "BEEN", "BEING",
    "DO", "DOES", "DID", "WILL", "WOULD", "SHALL", "SHOULD", "CAN", "COULD",
    "MAY", "MIGHT", "MUST", "TO", "OF", "AT", "IN", "ON", "FOR", "WITH", "AS",
    "THAT", "WHICH", "VERY", "REALLY", "JUST", "IM", "YOUVE", "WEVE", "THEYRE"
  ]);

  const TIME_WORDS = new Set([
    "TODAY", "TOMORROW", "YESTERDAY", "NOW", "MORNING", "NIGHT", "TIME",
    "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY",
    "LATER", "BEFORE", "AFTER", "ALWAYS"
  ]);
  const GREETING_WORDS = new Set(["HELLO", "NAMASTE", "GOODBYE", "WELCOME", "PLEASE", "EXCUSE-ME"]);
  const WH_WORDS = new Set(["WHAT", "WHERE", "WHEN", "WHO", "WHY", "HOW"]);
  const NEG_WORDS = new Set(["NOT", "NO"]);
  const YN_STARTERS = new Set(["IS", "ARE", "AM", "WAS", "WERE", "DO", "DOES", "DID", "CAN", "COULD", "WILL", "WOULD", "HAVE", "HAS"]);
  const SUBJECT_WORDS = new Set(["I", "YOU", "WE", "THEY", "HE", "SHE", "MY", "YOUR"]);
  const VERB_WORDS = new Set([
    "GO", "COME", "EAT", "DRINK", "SLEEP", "WORK", "LEARN", "STUDY", "HELP",
    "LIKE", "LOVE", "WANT", "NEED", "KNOW", "UNDERSTAND", "THINK", "SEE",
    "HEAR", "SPEAK", "SIGN", "MEET", "WAIT", "STOP", "READ", "WRITE", "GIVE",
    "PAY", "BUY", "SELL", "CALL", "SEND", "START", "FINISH", "TRY", "REMEMBER",
    "FORGET", "ASK", "ANSWER", "PLAY", "SING", "COOK", "WASH", "OPEN", "CLOSE"
  ]);

  const SIGN_EXPRESSIONS = {
    HELLO: "GREETING",
    NAMASTE: "GREETING",
    GOODBYE: "GREETING",
    WELCOME: "HAPPY",
    "THANK-YOU": "HAPPY",
    HAPPY: "HAPPY",
    LOVE: "HAPPY",
    LIKE: "HAPPY",
    GOOD: "HAPPY",
    FRIEND: "HAPPY",
    SORRY: "SAD",
    SAD: "SAD",
    TIRED: "SAD",
    BAD: "SAD",
    ANGRY: "ANGRY",
    THINK: "THINKING",
    NO: "NEGATION",
    NOT: "NEGATION",
  };

  function normalizeWord(raw, lexicon) {
    let w = raw.toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if (!w) return null;
    if (w === "I'M" || w === "IM") return "I";
    const compact = w.replace(/'/g, "");
    if (DROP_WORDS.has(compact)) return null;
    if (lexicon[w]) return w;
    if (SYNONYMS[compact]) return SYNONYMS[compact];
    if (w.endsWith("S") && w.length > 3 && lexicon[w.slice(0, -1)]) return w.slice(0, -1);
    return w;
  }

  function translateClause(clauseText, assets) {
    const lexicon = assets.lexicon || {};
    const fs = assets.fingerspelling || {};
    const trimmed = clauseText.trim();
    if (!trimmed) return { glosses: [], expr: "NEUTRAL" };

    const rawTokens = trimmed.split(/\s+/);
    const firstRaw = (rawTokens[0] || "").toUpperCase().replace(/[^A-Z]/g, "");
    const hasQMark = trimmed.includes("?");

    const greetTokens = [];
    const timeTokens = [];
    const subjTokens = [];
    const objTokens = [];
    const verbTokens = [];
    const negTokens = [];
    const whTokens = [];

    for (const raw of rawTokens) {
      const norm = normalizeWord(raw, lexicon);
      if (!norm) continue;
      if (GREETING_WORDS.has(norm)) greetTokens.push(norm);
      else if (TIME_WORDS.has(norm)) timeTokens.push(norm);
      else if (WH_WORDS.has(norm)) whTokens.push(norm);
      else if (NEG_WORDS.has(norm)) negTokens.push(norm);
      else if (SUBJECT_WORDS.has(norm) && subjTokens.length === 0) subjTokens.push(norm);
      else if (VERB_WORDS.has(norm)) verbTokens.push(norm);
      else objTokens.push(norm);
    }

    const ordered = [...greetTokens, ...timeTokens, ...subjTokens, ...objTokens, ...verbTokens, ...negTokens, ...whTokens];
    const deduped = [];
    for (const t of ordered) {
      if (deduped.length === 0 || deduped[deduped.length - 1] !== t) deduped.push(t);
    }

    let expr = "NEUTRAL";
    if (whTokens.length > 0) expr = "QUESTION_WH";
    else if (hasQMark || YN_STARTERS.has(firstRaw)) expr = "QUESTION_YN";
    else if (negTokens.length > 0) expr = "NEGATION";
    else {
      for (const t of deduped) {
        if (SIGN_EXPRESSIONS[t]) {
          expr = SIGN_EXPRESSIONS[t];
          break;
        }
      }
    }
    return { glosses: deduped, expr, lexicon, fs };
  }

  function expandNumbersAndTimes(text) {
    function numTokens(nStr) {
      if (nStr === "10" || nStr === "100" || nStr === "1000") return nStr;
      if (nStr.length === 4 && nStr.endsWith("000") && nStr[0] !== "0") return `${nStr[0]} 1000`;
      if (nStr.length === 3 && nStr.endsWith("00") && nStr[0] !== "0") return `${nStr[0]} 100`;
      return nStr.split("").join(" ");
    }
    let out = text.replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) =>
      `TIME ${numTokens(h)}` + (m === "00" ? "" : ` ${numTokens(m)}`)
    );
    out = out.replace(/[₹$]\s*(\d+)\b/g, (_, n) => `MONEY ${numTokens(n)}`);
    out = out.replace(/\b(\d+)\b/g, (_, n) => numTokens(n));
    return out;
  }

  function translateEnglishToISL(text, assets) {
    const cleaned = (text || "").trim();
    if (!cleaned || !assets) {
      return { english: "", glosses: [], sentenceExpression: "NEUTRAL", timeline: [] };
    }

    let preprocessed = expandNumbersAndTimes(cleaned);
    for (const [pattern, replacement] of MULTIWORD_MAP) {
      preprocessed = preprocessed.replace(pattern, replacement);
    }

    // Split on sentence boundaries while keeping '?' for Y/N detection
    const clauses = preprocessed.split(/(?<=[.!?])\s+/);
    const allGlosses = [];
    const timeline = [];
    let dominantExpr = "NEUTRAL";

    for (const clause of clauses) {
      const { glosses, expr } = translateClause(clause, assets);
      if (!glosses.length) continue;
      allGlosses.push(...glosses);
      if (expr !== "NEUTRAL") dominantExpr = expr;

      for (const token of glosses) {
        if (assets.lexicon[token]) {
          const sign = assets.lexicon[token];
          const signExpr = sign.expression !== "NEUTRAL" ? sign.expression : expr;
          timeline.push({
            gloss: token,
            label: token,
            type: "lexicon",
            poseKey: token,
            duration: sign.duration,
            expression: signExpr,
          });
        } else if (assets.fingerspelling[token]) {
          const sign = assets.fingerspelling[token];
          timeline.push({
            gloss: token,
            label: token,
            type: /^\d+$/.test(token) ? "number" : "fingerspell",
            poseKey: token,
            duration: sign.duration,
            expression: expr,
          });
        } else {
          const chars = token.split("").filter((ch) => Boolean(assets.fingerspelling[ch]));
          chars.forEach((ch, idx) => {
            const sign = assets.fingerspelling[ch];
            timeline.push({
              gloss: token,
              label: `${token} [${ch}]`,
              char: ch,
              charIndex: idx,
              charTotal: chars.length,
              type: "fingerspell",
              poseKey: ch,
              duration: sign.duration,
              expression: expr,
            });
          });
        }
      }
    }

    return {
      english: cleaned,
      glosses: allGlosses,
      sentenceExpression: dominantExpr,
      timeline,
    };
  }

  global.ISLGrammar = { translateEnglishToISL };
})(window);
