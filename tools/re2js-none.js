// Firestore의 '파이프라인' 조회에서만 쓰는 정규식 묶음(약 150KB) 자리예요. 우리는 그 조회를 쓰지 않아서 빼요
export const RE2JS = { compile() { throw new Error('re2js is not included'); } };
