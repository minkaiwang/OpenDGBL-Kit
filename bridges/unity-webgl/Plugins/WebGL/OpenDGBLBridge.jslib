mergeInto(LibraryManager.library, {
  $OpenDGBL_SendUnityMessage: function (goName, methodName, payload) {
    if (typeof SendMessage === 'function') {
      SendMessage(goName, methodName, payload);
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.unityInstance &&
      typeof window.unityInstance.SendMessage === 'function'
    ) {
      window.unityInstance.SendMessage(goName, methodName, payload);
    }
  },

  OpenDGBL_IsReady: function () {
    return typeof window !== 'undefined' && window.OpenDGBL ? 1 : 0;
  },

  OpenDGBL_StartSession__deps: ['$OpenDGBL_SendUnityMessage'],
  OpenDGBL_StartSession: function (optsJsonPtr, gameObjectPtr, successMethodPtr, errorMethodPtr) {
    if (typeof window === 'undefined' || !window.OpenDGBL) {
      return;
    }
    var optsJson = UTF8ToString(optsJsonPtr);
    var goName = UTF8ToString(gameObjectPtr);
    var okMethod = UTF8ToString(successMethodPtr);
    var errMethod = UTF8ToString(errorMethodPtr);
    window.OpenDGBL.startSession(
      optsJson,
      function (sessionJson) {
        OpenDGBL_SendUnityMessage(goName, okMethod, String(sessionJson));
      },
      function (errMsg) {
        OpenDGBL_SendUnityMessage(goName, errMethod, String(errMsg));
      }
    );
  },

  OpenDGBL_ResumeSession__deps: ['$OpenDGBL_SendUnityMessage'],
  OpenDGBL_ResumeSession: function (sessionIdPtr, gameObjectPtr, successMethodPtr, errorMethodPtr) {
    if (typeof window === 'undefined' || !window.OpenDGBL) {
      return;
    }
    var sessionId = UTF8ToString(sessionIdPtr);
    var goName = UTF8ToString(gameObjectPtr);
    var okMethod = UTF8ToString(successMethodPtr);
    var errMethod = UTF8ToString(errorMethodPtr);
    window.OpenDGBL.resumeSession(
      sessionId,
      function (sessionJson) {
        OpenDGBL_SendUnityMessage(goName, okMethod, String(sessionJson));
      },
      function (errMsg) {
        OpenDGBL_SendUnityMessage(goName, errMethod, String(errMsg));
      }
    );
  },

  OpenDGBL_EndSession: function (payloadJsonPtr) {
    if (typeof window === 'undefined' || !window.OpenDGBL) {
      return;
    }
    window.OpenDGBL.endSession(UTF8ToString(payloadJsonPtr));
  },

  OpenDGBL_LogGameplay: function (eventTypePtr, payloadJsonPtr, optsJsonPtr) {
    if (typeof window === 'undefined' || !window.OpenDGBL) {
      return;
    }
    window.OpenDGBL.logGameplay(
      UTF8ToString(eventTypePtr),
      UTF8ToString(payloadJsonPtr),
      UTF8ToString(optsJsonPtr)
    );
  },

  OpenDGBL_LogSurvey: function (phasePtr, instrumentIdPtr, scoresJsonPtr) {
    if (typeof window === 'undefined' || !window.OpenDGBL) {
      return;
    }
    window.OpenDGBL.logSurvey(
      UTF8ToString(phasePtr),
      UTF8ToString(instrumentIdPtr),
      UTF8ToString(scoresJsonPtr)
    );
  },

  OpenDGBL_RequestScaffold__deps: ['$OpenDGBL_SendUnityMessage'],
  OpenDGBL_RequestScaffold: function (ctxJsonPtr, gameObjectPtr, successMethodPtr, errorMethodPtr) {
    if (typeof window === 'undefined' || !window.OpenDGBL) {
      return;
    }
    var ctxJson = UTF8ToString(ctxJsonPtr);
    var goName = UTF8ToString(gameObjectPtr);
    var okMethod = UTF8ToString(successMethodPtr);
    var errMethod = UTF8ToString(errorMethodPtr);
    window.OpenDGBL.requestScaffold(
      ctxJson,
      function (resultJson) {
        OpenDGBL_SendUnityMessage(goName, okMethod, String(resultJson));
      },
      function (errMsg) {
        OpenDGBL_SendUnityMessage(goName, errMethod, String(errMsg));
      }
    );
  },

  OpenDGBL_RecordScaffoldAdoption: function (requestIdPtr, adopted, levelIdPtr) {
    if (typeof window === 'undefined' || !window.OpenDGBL) {
      return;
    }
    window.OpenDGBL.recordScaffoldAdoption(
      UTF8ToString(requestIdPtr),
      Boolean(adopted),
      UTF8ToString(levelIdPtr)
    );
  },

  OpenDGBL_DownloadAnonymizedBundle: function (filenamePtr, rePseudonymizePtr) {
    if (typeof window === 'undefined' || !window.OpenDGBL) {
      return;
    }
    window.OpenDGBL.downloadAnonymizedBundle(
      UTF8ToString(filenamePtr),
      UTF8ToString(rePseudonymizePtr)
    );
  },

  OpenDGBL_DownloadOpenGameDataTSV: function (filenamePtr, rePseudonymizePtr) {
    if (typeof window === 'undefined' || !window.OpenDGBL) {
      return;
    }
    window.OpenDGBL.downloadOpenGameDataTSV(
      UTF8ToString(filenamePtr),
      UTF8ToString(rePseudonymizePtr)
    );
  }
});
