# 구글 로그인(Credential Manager)은 부품을 이름으로 찾아서, 안내 문서대로 남겨 둬요
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }

# 오류 기록에 줄 번호를 남겨요 (이름표는 AAB에 함께 들어가요)
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
