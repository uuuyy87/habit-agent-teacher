const _messages = {
    "zh-tw":{
        "language":"中文"
    },
    "en":{
        "language":"English"
    }
};
const _i18n = VueI18n.createI18n({
    locale: "zh-tw",
    messages: _messages,
    globalInjection: true,
    legacy:false,
})