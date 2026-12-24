// 팀원 페이지용: 앱 + Firestore Lite만 (로그인 없음)
import { initializeApp } from 'firebase/app';
import { getFirestore, doc, collection, getDoc, getDocs, setDoc, updateDoc, writeBatch, serverTimestamp, Timestamp } from 'firebase/firestore/lite';
window.FB = { initializeApp, getFirestore, doc, collection, getDoc, getDocs, setDoc, updateDoc, writeBatch, serverTimestamp, Timestamp };
