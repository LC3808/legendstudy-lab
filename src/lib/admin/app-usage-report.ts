import type {GaTable} from './ga4-report';
export const menuNames:Record<string,string>={home:'홈',materials:'자료실',study:'학습',lab:'LAB',essay:'논술',math_essay:'수리 논술',essay_history:'논술 내역',essay_growth:'논술 성장',my:'MY',bookmarks:'북마크',recent:'최근 본 자료',study_trends:'공부 추이',aspirations:'희망 대학',school:'학교',settings:'설정',feedback:'문의',notices:'공지사항',notifications:'알림',scores:'모의고사 성적',school_scores:'내신 성적'};
export const featureNames:Record<string,string>={material_search:'자료 검색 완료',pdf_view:'PDF 표시',bookmark_add:'자료 저장',bookmark_remove:'저장 취소',study_timer_start:'타이머 시작',study_timer_complete:'타이머 기록 저장',essay_lab_view:'논술 LAB 진입',essay_submit_start:'첨삭 시작',
 meal_expand:'급식 펼치기',
 meal_board_view:'급식 자랑 진입',
 meal_post_create:'급식 게시 완료',
 meal_comment_create:'댓글 등록 완료',
 meal_like:'좋아요 반영',
 calendar_expand:'달력 펼치기',
 school_schedule_pin:'학교 일정 고정',
 calendar_more:'주요 일정 더보기',
 mock_exam_select:'시험 선택',
 wrong_note_view:'오답 목록 조회',
 wrong_note_detail:'오답 상세',
 wrong_note_paper_view:'오답 원본 표시',
 mock_scores_view:'수능 성적 진입',
 result_cutoff_view:'결과 등급컷 펼치기',
 internal_lab_view:'내신 LAB 진입',
 grade_batch_save:'내신 성적 저장',
 transcript_ocr_result:'성적표 OCR 행 인식',
 admission_history_view:'공개 입결 화면',
 scenario_result:'성적 시뮬레이션 결과',
 school_exam_open:'학교 기출 열기',
 school_ai_result:'AI 응용 문제 결과',
 grade_cutoff_view:'자료 등급컷 조회',
 essay_completed:'첨삭 완료 확인',
 essay_rewrite_start:'재작성 시작',
 essay_rewrite_submit:'재작성 제출',
 essay_rewrite_completed:'재작성 완료 확인',
};
export type AppPlatform='all'|'ios'|'android';
export type AppUsageReport = {version:'ga4-app-usage-v1';state:'UNCONNECTED'} | {
 version:'ga4-app-usage-v1';state:'CONNECTED';propertyId:string;streamIds:string[];
 from:string;to:string;timeZone:string;fetchedAt:string;
 platform?:AppPlatform;summary?:GaTable;events?:GaTable;screens?:GaTable;menuClicks?:GaTable|null;firstObserved?:string|null;lastObserved?:string|null;observationFrom?:string;
 active:{days:1|7|30;from:string;to:string;users:number|null}[];
 menusByUsers:GaTable|null;menusByViews:GaTable|null;materials:GaTable|null;
 missingDimensions:string[];titlesUnavailable:boolean;thresholded:boolean;sampled:boolean;dataLoss:boolean;
};
