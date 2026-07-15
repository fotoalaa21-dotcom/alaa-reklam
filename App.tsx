
import React, { useState, useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import Navbar from './components/Navbar';
import BottomNavigation from './components/BottomNavigation';
import Hero from './components/Hero';
import ShopSection from './components/ShopSection';
import Footer from './components/Footer';
import About from './components/About';
import Contact from './components/Contact';
import CartDrawer from './components/CartDrawer';
import FavoritesDrawer from './components/FavoritesDrawer';
import AIChat from './components/AIChat';
import FloatingAIChat from './components/FloatingAIChat';
import { ProductPage } from './components/ProductPage';
import SmartCalculator from './components/SmartCalculator';
import { CameraMeasurer } from './components/CameraMeasurer';
import ProfilePage from './components/ProfilePage';
import { Checkout } from './components/Checkout';
import { CartPage } from './components/CartPage';
import { FavoritesPage } from './components/FavoritesPage';
import ProductDetailModal from './components/ProductDetailModal';
import { PRODUCTS_DB } from './constants';
import { FeaturedCategories, Testimonials, ClientLogos, PromoBanner, LatestProducts, ProcessWorkflow } from './components/HomeWidgets';
import { Lang, CartItem, Product, SmartCalcResult, User } from './types';
import { PersonalizedFeed } from './components/PersonalizedFeed';
import { saveUserToFirestore, saveCartToFirestore, listenToUserCart, signOutUser } from './firebaseService';
import AdminDashboard from './components/AdminDashboard';
import { AnimatePresence } from 'motion/react';

const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>('ar');
  const [currentPage, setCurrentPage] = useState<string>('home');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isFavOpen, setIsFavOpen] = useState(false);
  const [targetCategory, setTargetCategory] = useState<number | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  useEffect(() => {
    document.documentElement.classList.remove('dark');
    localStorage.removeItem('alaa_dark_mode');
  }, []);

  // Persist search queries to search history for AI Mind Reader recommendations
  useEffect(() => {
    if (searchQuery && searchQuery.trim().length > 2) {
      const delayDebounce = setTimeout(() => {
        try {
          const searchRaw = localStorage.getItem('alaa_search_history') || '[]';
          const searches = JSON.parse(searchRaw) as string[];
          const cleanQuery = searchQuery.trim().toLowerCase();
          if (!searches.includes(cleanQuery)) {
            const updated = [cleanQuery, ...searches].slice(0, 5);
            localStorage.setItem('alaa_search_history', JSON.stringify(updated));
            window.dispatchEvent(new CustomEvent('alaa-product-viewed')); // Re-trigger feed update
          }
        } catch (err) {
          console.error(err);
        }
      }, 1000); // 1s debounce to avoid capturing every keystroke
      return () => clearTimeout(delayDebounce);
    }
  }, [searchQuery]);

  // Sync active user session on mount and listen to updates
  useEffect(() => {
    // Listen to real Firebase Auth changes
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        if (firebaseUser) {
          // Direct fetch from Firestore, no complex caching
          const userRef = doc(db, 'users', firebaseUser.uid);
          let docSnap;
          try {
            docSnap = await getDoc(userRef);
            if (docSnap.exists()) {
              const userData = docSnap.data() as User;
              const enrichedUser = { ...userData, id: firebaseUser.uid };
              setCurrentUser(enrichedUser);
              sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(enrichedUser));
            } else {
              // New user created via Google Auth or email signup whose Firestore profile isn't saved yet
              const defaultUser: User = {
                id: firebaseUser.uid,
                name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'مستخدم جديد',
                email: firebaseUser.email || '',
                phone: firebaseUser.phoneNumber || '',
                address: '',
                city: '',
                district: '',
                industry: '',
                notificationsEnabled: true,
                isNewUser: true
              };
              setCurrentUser(defaultUser);
              sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(defaultUser));
            }
          } catch (getDocErr) {
            console.warn("Firestore getDoc failed during active session synchronization (offline?). Attempting local fallback.", getDocErr);
            const activeSession = sessionStorage.getItem('alaa_logged_in_user');
            if (activeSession) {
              const parsed = JSON.parse(activeSession);
              if (parsed && parsed.id === firebaseUser.uid) {
                setCurrentUser(parsed);
                return;
              }
            }
            // Fallback user from firebaseUser data
            const fallbackUser: User = {
              id: firebaseUser.uid,
              name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'مستخدم جديد',
              email: firebaseUser.email || '',
              phone: firebaseUser.phoneNumber || '',
              address: '',
              city: '',
              district: '',
              industry: '',
              notificationsEnabled: true,
              isNewUser: false
            };
            setCurrentUser(fallbackUser);
            sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(fallbackUser));
          }
        } else {
          // No active Firebase Auth session. Check if there's an active mock session
          const activeSession = sessionStorage.getItem('alaa_logged_in_user');
          if (activeSession) {
            const parsed = JSON.parse(activeSession);
            // Allow staying in a mock session for testing, unless it's a real Firebase user who signed out
            if (parsed && parsed.id && parsed.id.startsWith('user-')) {
              setCurrentUser(parsed);
            } else {
              setCurrentUser(null);
              sessionStorage.removeItem('alaa_logged_in_user');
            }
          } else {
            setCurrentUser(null);
          }
        }
      } catch (err) {
        console.error("Error synchronizing active user session:", err);
      }
    });

    const handleLocalUserChanged = () => {
      try {
        const activeSession = sessionStorage.getItem('alaa_logged_in_user');
        if (activeSession) {
          setCurrentUser(JSON.parse(activeSession));
        } else {
          setCurrentUser(null);
        }
      } catch (err) {
        console.error(err);
      }
    };

    window.addEventListener('alaa-user-changed', handleLocalUserChanged);
    window.addEventListener('order-placed', handleLocalUserChanged);

    return () => {
      unsubscribe();
      window.removeEventListener('alaa-user-changed', handleLocalUserChanged);
      window.removeEventListener('order-placed', handleLocalUserChanged);
    };
  }, []);

  // Restore product detail page after successful login
  useEffect(() => {
    if (currentUser) {
      try {
        const redirectProdId = sessionStorage.getItem('alaa_redirect_product_id');
        if (redirectProdId) {
          sessionStorage.removeItem('alaa_redirect_product_id');
          const found = PRODUCTS_DB.find(p => p.id === redirectProdId);
          if (found) {
            setActiveProduct(found);
            setCurrentPage('product-detail');
          }
        }
      } catch (err) {
        console.error("Error restoring product redirection after login:", err);
      }
    }
  }, [currentUser]);

  // Supplementary profile form states for first-time signups
  const [subName, setSubName] = useState('');
  const [subPhone, setSubPhone] = useState('');
  const [subAddress, setSubAddress] = useState('');
  const [subCity, setSubCity] = useState('');
  const [subDistrict, setSubDistrict] = useState('');
  const [subIndustry, setSubIndustry] = useState('');
  const [subNotificationsEnabled, setSubNotificationsEnabled] = useState(true);
  const [isLocatingSub, setIsLocatingSub] = useState(false);
  const [subSuccessMsg, setSubSuccessMsg] = useState('');
  const [subErrorMsg, setSubErrorMsg] = useState('');
  const [isSubmittingSubForm, setIsSubmittingSubForm] = useState(false);

  // Sync inputs with currentUser when it changes
  useEffect(() => {
    if (currentUser) {
      setSubName(currentUser.name || '');
      setSubPhone(currentUser.phone || '');
      setSubAddress(currentUser.address || '');
      setSubCity(currentUser.city || '');
      setSubDistrict(currentUser.district || '');
      setSubIndustry(currentUser.industry || '');
      setSubNotificationsEnabled(currentUser.notificationsEnabled !== false);
    }
  }, [currentUser]);

  // Handle Geolocation reverse lookup for registration modal
  const handleAutoLocateSub = () => {
    if (!navigator.geolocation) {
      setSubErrorMsg(lang === 'ar' ? '❌ ميزة تحديد الموقع غير مدعومة في متصفحك الحالي.' : '❌ Konum belirleme tarayıcınız tarafından desteklenmiyor.');
      return;
    }

    setIsLocatingSub(true);
    setSubErrorMsg('');
    setSubSuccessMsg('');

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=${lang}`
          );
          
          if (!response.ok) {
            throw new Error('Failed to fetch address');
          }

          const data = await response.json();
          const addr = data.address || {};
          
          const road = addr.road || addr.suburb || '';
          const neighborhood = addr.neighbourhood || '';
          const sub = addr.suburb || addr.town || addr.village || '';
          const state = addr.province || addr.state || addr.city || '';
          const districtVal = addr.suburb || addr.district || addr.county || '';

          const fullAddressString = [road, neighborhood, sub, districtVal, state]
            .filter(Boolean)
            .join(', ');

          setSubAddress(data.display_name || fullAddressString);
          setSubCity(state || addr.city || '');
          setSubDistrict(districtVal || '');
          
          setSubSuccessMsg(lang === 'ar' ? '📍 تم تحديد موقعك الحالي بنجاح وملاء الفراغات!' : '📍 Konumunuz başarıyla belirlendi ve dolduruldu!');
        } catch (error) {
          console.error('Error reverse geocoding in modal:', error);
          setSubErrorMsg(lang === 'ar' ? '⚠️ عذراً، تعذر جلب العنوان التفصيلي تلقائياً. يرجى كتابته يدوياً.' : '⚠️ Adres bilgisi otomatik alınamadı, lütfen manuel doldurun.');
        } finally {
          setIsLocatingSub(false);
        }
      },
      (error) => {
        console.error('Geolocation error in modal:', error);
        setIsLocatingSub(false);
        if (error.code === error.PERMISSION_DENIED) {
          setSubErrorMsg(lang === 'ar' ? '❌ يرجى السماح للمتصفح بالوصول لموقعك لتتمكن من استخدام هذه الميزة.' : '❌ Lütfen bu özelliği kullanmak için konum erişimine izin verin.');
        } else {
          setSubErrorMsg(lang === 'ar' ? '❌ تعذر تحديد موقعك الحالي، يرجى ملء العنوان يدوياً.' : '❌ Konumunuz belirlenemedi, lütfen manuel doldurun.');
        }
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Handle saving supplementary profile details
  const handleSaveSupplementaryData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    if (!subName.trim() || !subPhone.trim() || !subAddress.trim()) {
      setSubErrorMsg(lang === 'ar' ? '⚠️ يرجى ملء جميع الحقول المطلوبة' : '⚠️ Lütfen tüm alanları doldurunuz');
      return;
    }

    const updatedUser: User = {
      ...currentUser,
      name: subName.trim(),
      phone: subPhone.trim(),
      address: subAddress.trim(),
      city: subCity.trim(),
      district: subDistrict.trim(),
      industry: subIndustry.trim(),
      notificationsEnabled: subNotificationsEnabled,
      isNewUser: false // Complete registration
    };

    // Human-centric instant feedback: save to Firestore in the background for hyper-speed
    try {
      setIsSubmittingSubForm(true);
      
      // Instantly update local state & cache so user transitions without delay
      setCurrentUser(updatedUser);
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      window.dispatchEvent(new Event('alaa-user-changed'));

      // Save in the background without making the user wait
      saveUserToFirestore(updatedUser).catch(err => {
        console.error("Background save to Firestore failed:", err);
      });

      // Warm, social message instead of robotic status message
      setToastMsg(lang === 'ar' ? 'أهلاً بك معنا، جهزنا لك كل شيء! 🎉' : 'Aramıza hoş geldiniz, her şeyi sizin için hazırladık! 🎉');
      setToastShow(true);
      setToastKey(prev => prev + 1);
    } catch (err) {
      console.error("Error updating local active user:", err);
    } finally {
      setIsSubmittingSubForm(false);
    }
  };

  // Handle logout from the supplementary form
  const handleCancelSupplementaryData = async () => {
    try {
      await signOutUser();
    } catch (err) {
      console.error("Error signing out:", err);
    }
    setCurrentUser(null);
    sessionStorage.removeItem('alaa_logged_in_user');
    window.dispatchEvent(new Event('alaa-user-changed'));
  };
  
  // Modal State (Lifted Up) & Page Detail Controllers
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [quickAddProduct, setQuickAddProduct] = useState<Product | null>(null);
  const [isCameraMeasurerOpen, setIsCameraMeasurerOpen] = useState(false);
  const [prefilledWidth, setPrefilledWidth] = useState("");
  const [prefilledHeight, setPrefilledHeight] = useState("");

  // 🌐 Visual Google Account Selector states
  const [isGoogleAuthModalOpen, setIsGoogleAuthModalOpen] = useState(false);
  const [googleCustomEmail, setGoogleCustomEmail] = useState('');
  const [googleCustomName, setGoogleCustomName] = useState('');
  const [showGoogleCustomForm, setShowGoogleCustomForm] = useState(false);

  useEffect(() => {
    const handleShowGoogleAuth = () => {
      setIsGoogleAuthModalOpen(true);
      setShowGoogleCustomForm(false);
      setGoogleCustomEmail('');
      setGoogleCustomName('');
    };
    window.addEventListener('show-google-auth-modal', handleShowGoogleAuth);
    return () => {
      window.removeEventListener('show-google-auth-modal', handleShowGoogleAuth);
    };
  }, []);

  const handleSelectGoogleAccount = (email: string, name: string) => {
    setIsGoogleAuthModalOpen(false);
    if ((window as any).__resolveGoogleLogin) {
      (window as any).__resolveGoogleLogin(email, name);
    }
  };

  const handleCancelGoogleLogin = () => {
    setIsGoogleAuthModalOpen(false);
    if ((window as any).__rejectGoogleLogin) {
      (window as any).__rejectGoogleLogin();
    }
  };

  const handleOpenProductDetail = (prod: Product | null) => {
    if (prod && !currentUser) {
      setToastMsg(lang === 'ar' ? 'يرجى تسجيل الدخول أولاً للتمكن من رؤية تفاصيل المنتجات والطلب! 🔒' : 'Ürün detaylarını görmek ve sipariş vermek için lütfen önce giriş yapın! 🔒');
      setToastShow(true);
      setToastKey(prev => prev + 1);
      setCurrentPage('profile');
      return;
    }
    setActiveProduct(prod);
    if (prod) {
      setCurrentPage('product-detail');
      try {
        const historyRaw = localStorage.getItem('alaa_view_history') || '[]';
        const history = JSON.parse(historyRaw) as string[];
        const filtered = history.filter(id => id !== prod.id);
        const updated = [prod.id, ...filtered].slice(0, 10);
        localStorage.setItem('alaa_view_history', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('alaa-product-viewed', { detail: prod.id }));
      } catch (err) {
        console.error(err);
      }
    } else {
      setCurrentPage('shop');
    }
  };

  // Hash Routing Listener for Direct Sharing / SEO Link Support
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      if (hash.startsWith('#/product/')) {
        const prodId = hash.replace('#/product/', '');
        const found = PRODUCTS_DB.find(p => p.id === prodId);
        if (found) {
          setActiveProduct(found);
          setCurrentPage('product-detail');
        }
      } else if (hash === '#/cart' || hash === '#/cart-page') {
        setCurrentPage('cart-page');
      } else if (hash === '#/favorites' || hash === '#/favorites-page') {
        setCurrentPage('favorites-page');
      } else if (hash === '#/orders' || hash === '#/profile') {
        setCurrentPage('profile');
      } else if (hash === '#/checkout') {
        setCurrentPage('checkout');
      } else if (hash === '#/shop') {
        setCurrentPage('shop');
      } else if (hash === '#/ai-chat') {
        setCurrentPage('ai-chat');
      } else if (hash === '#/about') {
        setCurrentPage('about');
      } else if (hash === '#/contact') {
        setCurrentPage('contact');
      } else if (hash === '#/settings') {
        setCurrentPage('profile');
      } else if (hash === '' || hash === '#/' || hash === '#/home') {
        setCurrentPage('home');
      }
    };

    handleHashChange(); // Run on initial load
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Sync current active page & activeProduct back to browser address bar hash
  useEffect(() => {
    if (currentPage === 'product-detail' && activeProduct) {
      if (window.location.hash !== `#/product/${activeProduct.id}`) {
        window.location.hash = `#/product/${activeProduct.id}`;
      }
    } else if (currentPage === 'cart-page') {
      if (window.location.hash !== '#/cart') window.location.hash = '#/cart';
    } else if (currentPage === 'favorites-page') {
      if (window.location.hash !== '#/favorites') window.location.hash = '#/favorites';
    } else if (currentPage === 'profile') {
      if (window.location.hash !== '#/profile') window.location.hash = '#/profile';
    } else if (currentPage === 'checkout') {
      if (window.location.hash !== '#/checkout') window.location.hash = '#/checkout';
    } else if (currentPage === 'shop') {
      if (window.location.hash !== '#/shop') window.location.hash = '#/shop';
    } else if (currentPage === 'ai-chat') {
      if (window.location.hash !== '#/ai-chat') window.location.hash = '#/ai-chat';
    } else if (currentPage === 'about') {
      if (window.location.hash !== '#/about') window.location.hash = '#/about';
    } else if (currentPage === 'contact') {
      if (window.location.hash !== '#/contact') window.location.hash = '#/contact';
    } else if (currentPage === 'settings') {
      if (window.location.hash !== '#/profile') window.location.hash = '#/profile';
    } else if (currentPage === 'home') {
      if (window.location.hash && !window.location.hash.startsWith('#/product/')) {
        window.location.hash = '';
      }
    }
  }, [currentPage, activeProduct]);

  // Reset active product state when navigating away from the product detail page to prevent automatic popups
  useEffect(() => {
    if (currentPage !== 'product-detail') {
      setActiveProduct(null);
      setPrefilledWidth("");
      setPrefilledHeight("");
    }
  }, [currentPage]);

  // Toast Notification State
  const [toastShow, setToastShow] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastKey, setToastKey] = useState(0);

  useEffect(() => { 
    window.scrollTo(0, 0); 
  }, [currentPage]);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 300) {
        setShowScrollTop(true);
      } else {
        setShowScrollTop(false);
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (toastShow) {
      const timer = setTimeout(() => {
        setToastShow(false);
      }, 3500);
      return () => clearTimeout(timer);
    }
  }, [toastShow, toastKey]);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Synchronize cart with Firestore in real-time when user is logged in
  useEffect(() => {
    if (!currentUser) {
      // If not logged in, load cart from localStorage
      const savedCart = localStorage.getItem('alaa_cart');
      if (savedCart) {
        try {
          setCart(JSON.parse(savedCart));
        } catch (e) {
          console.error(e);
        }
      } else {
        setCart([]);
      }
      return;
    }

    // Set up Firestore listener for the logged-in user's cart
    const unsubscribe = listenToUserCart(currentUser.id, (firestoreItems) => {
      setCart(firestoreItems);
      localStorage.setItem('alaa_cart', JSON.stringify(firestoreItems));
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser]);

  const safeAddToCart = (item: Partial<CartItem> & { productId: string; productName: string; price: number; quantity: number }) => {
    try {
      if (!currentUser) {
        setToastMsg(lang === 'ar' ? 'يرجى تسجيل الدخول أولاً للتمكن من إضافة المنتجات والطلب! 🔒' : 'Sipariş vermek ve ürünleri eklemek için lütfen önce giriş yapın! 🔒');
        setToastShow(true);
        setToastKey(prev => prev + 1);
        setCurrentPage('profile');
        return;
      }

      if (!item || !item.productId) {
        console.error("safeAddToCart: Missing item or product id", item);
        setToastMsg(lang === 'ar' ? `⚠️ عذراً، حدث خطأ أثناء إضافة المنتج` : `⚠️ Ürün eklenirken bir hata oluştu`);
        setToastShow(true);
        setToastKey(prev => prev + 1);
        return;
      }

      // Ensure cart is a valid array
      const currentCart = Array.isArray(cart) ? cart : [];

      // Generate an ID if not provided, or ensure it is uniquely suffix-appended with a timestamp to prevent collisions
      const itemId = item.id || `${item.productId}_${Date.now()}`;
      
      // Format full item with reliable fallbacks
      const formattedItem: CartItem = {
        id: itemId,
        productId: item.productId,
        productName: item.productName || (lang === 'ar' ? 'منتج غير معروف' : 'Bilinmeyen Ürün'),
        price: typeof item.price === 'number' && !isNaN(item.price) ? item.price : 0,
        quantity: typeof item.quantity === 'number' && item.quantity > 0 && !isNaN(item.quantity) ? item.quantity : 1,
        image: item.image || "https://placehold.co/600x400/f1f5f9/1e3a8a?text=Foto+Alaa",
        variantName: item.variantName || undefined,
        width: item.width || undefined,
        height: item.height || undefined,
        fileUrl: item.fileUrl || undefined,
        fileName: item.fileName || undefined,
        note: item.note || undefined,
      };

      // Check if the exact item with same configuration already exists in the cart to merge quantities
      const existingIndex = currentCart.findIndex(cartItem => 
        cartItem &&
        cartItem.productId === formattedItem.productId && 
        cartItem.variantName === formattedItem.variantName &&
        cartItem.width === formattedItem.width &&
        cartItem.height === formattedItem.height &&
        cartItem.fileUrl === formattedItem.fileUrl
      );

      let updatedCart: CartItem[] = [];
      if (existingIndex > -1) {
        updatedCart = currentCart.map((cartItem, idx) => {
          if (idx === existingIndex) {
            return {
              ...cartItem,
              quantity: (cartItem.quantity || 0) + formattedItem.quantity,
              price: (cartItem.price || 0) + formattedItem.price
            };
          }
          return cartItem;
        });
      } else {
        updatedCart = [...currentCart, formattedItem];
      }

      // Instantaneous UI Update and Local Persistence (Fast Path)
      setCart(updatedCart);
      localStorage.setItem('alaa_cart', JSON.stringify(updatedCart));

      if (currentUser && currentUser.id) {
        saveCartToFirestore(currentUser.id, updatedCart).catch(err => console.error("Firestore safeAddToCart Error:", err));
      }

      setToastMsg(lang === 'ar' ? `✅ تم إضافة ${formattedItem.productName} إلى السلة` : `✅ ${formattedItem.productName} sepete eklendi`);
      setToastShow(true);
      setToastKey(prev => prev + 1);
      
      // Ensure we do NOT open any drawers automatically or redirect, keeping user on the page exactly as requested:
      // "الإضافة السريعة الفورية للسلة (بدون مغادرة الصفحة): يجب ان تعمل في السله بل خارج فقط"
      setIsCartOpen(false);
    } catch (error) {
      console.error("Bulletproof safeAddToCart caught error:", error);
      setToastMsg(lang === 'ar' ? `⚠️ حدث خطأ غير متوقع أثناء إضافة المنتج` : `⚠️ Beklenmedik bir hata oluştu`);
      setToastShow(true);
      setToastKey(prev => prev + 1);
    }
  };

  const addToCart = safeAddToCart;

  const removeFromCart = (itemId: string) => {
    const updatedCart = cart.filter(item => item.id !== itemId);
    if (currentUser) {
      saveCartToFirestore(currentUser.id, updatedCart).catch(err => console.error(err));
    } else {
      setCart(updatedCart);
      localStorage.setItem('alaa_cart', JSON.stringify(updatedCart));
    }
  };

  const clearCart = () => {
    if (currentUser) {
      saveCartToFirestore(currentUser.id, []).catch(err => console.error(err));
    } else {
      setCart([]);
      localStorage.setItem('alaa_cart', JSON.stringify([]));
    }
  };

  const handleSetCart = (newCart: CartItem[] | ((prev: CartItem[]) => CartItem[])) => {
    const resolvedCart = typeof newCart === 'function' ? newCart(cart) : newCart;
    if (currentUser) {
      saveCartToFirestore(currentUser.id, resolvedCart).catch(err => console.error(err));
    } else {
      setCart(resolvedCart);
      localStorage.setItem('alaa_cart', JSON.stringify(resolvedCart));
    }
  };

  const toggleFavorite = (productId: string) => {
    setFavorites(prev => 
      prev.includes(productId) 
        ? prev.filter(id => id !== productId) 
        : [...prev, productId]
    );
  };

  // Handler for clicking a category on the homepage
  const handleFeaturedCategoryClick = (id: number) => {
    setTargetCategory(id);
    setCurrentPage('shop');
  };

  const pageToHash: Record<string, string> = {
    'home': '#/',
    'shop': '#/shop',
    'ai-chat': '#/ai-chat',
    'about': '#/about',
    'contact': '#/contact',
    'orders': '#/orders',
    'checkout': '#/checkout',
    'cart-page': '#/cart',
    'favorites-page': '#/favorites',
    'settings': '#/settings',
    'profile': '#/profile',
  };

  // When opening shop directly, reset target category unless specific intent
  const handlePageChange = (page: string) => {
    if (page !== 'shop') setTargetCategory(null);
    setIsCartOpen(false);
    setIsFavOpen(false);
    setCurrentPage(page);
    const targetHash = pageToHash[page] || '#/';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className={`min-h-screen flex flex-col ${lang === 'tr' ? 'font-sans' : 'font-cairo'} text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-950 transition-colors duration-300`}>
      <Navbar 
        lang={lang} 
        setLang={setLang} 
        setPage={handlePageChange} 
        currentPage={currentPage}
        cartCount={cart?.length || 0}
        favCount={favorites?.length || 0}
        openCart={() => handlePageChange('cart-page')}
        openFav={() => handlePageChange('favorites-page')}
        openCameraMeasurer={() => setIsCameraMeasurerOpen(true)}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedCategory={targetCategory}
        setSelectedCategory={setTargetCategory}
        currentUser={currentUser}
        setCurrentUser={setCurrentUser}
        addToCart={addToCart}
        onOpenProductModal={handleOpenProductDetail}
      />
      
      <div className="flex-grow pt-[72px] md:pt-[156px] bg-slate-100 flex flex-col transition-colors duration-300">
        {currentPage === 'home' && (
        <>
          <Hero 
            lang={lang} 
            setPage={handlePageChange} 
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
          />
          
          <div className="bg-white border-y border-slate-100 py-10 shadow-sm relative z-20">
            <div className="container mx-auto px-4 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
              <div><h3 className="text-3xl font-extrabold text-blue-600">+27</h3><p className="text-slate-500 font-medium text-sm mt-1">{lang === 'ar' ? 'عاماً من الخبرة' : 'Yıllık Deneyim'}</p></div>
              <div><h3 className="text-3xl font-extrabold text-blue-600">+5k</h3><p className="text-slate-500 font-medium text-sm mt-1">{lang === 'ar' ? 'عميل سعيد' : 'Mutlu Müşteri'}</p></div>
              <div><h3 className="text-3xl font-extrabold text-blue-600">24/7</h3><p className="text-slate-500 font-medium text-sm mt-1">{lang === 'ar' ? 'دعم فني' : 'Destek'}</p></div>
              <div><h3 className="text-3xl font-extrabold text-blue-600">100%</h3><p className="text-slate-500 font-medium text-sm mt-1">{lang === 'ar' ? 'جودة' : 'Kalite'}</p></div>
            </div>
          </div>

          {/* AI Mind Reader & Smart Personalized Feed */}
          <PersonalizedFeed 
            lang={lang}
            onOpenProductModal={handleOpenProductDetail}
            addToCart={addToCart}
            favorites={favorites}
            toggleFavorite={toggleFavorite}
            cart={cart}
            setPage={handlePageChange}
          />

          <ClientLogos lang={lang} />
          
          <PromoBanner lang={lang} />

          {/* New Curated Products Section for Homepage */}
          <LatestProducts 
            lang={lang} 
            onOpenModal={handleOpenProductDetail} 
            onOpenOptionModal={setQuickAddProduct}
            onViewAll={() => setCurrentPage('shop')}
            favorites={favorites}
            toggleFavorite={toggleFavorite}
            addToCart={addToCart}
          />

          {/* New Interactive Design, Execution, & Shipping Workflow Section */}
          <ProcessWorkflow lang={lang} />

          <Testimonials lang={lang} />
        </>
      )}

      {currentPage === 'shop' && (
        <ShopSection 
            lang={lang} 
            addToCart={addToCart} 
            selectedCategory={targetCategory} 
            onOpenModal={handleOpenProductDetail}
            onOpenOptionModal={setQuickAddProduct}
            favorites={favorites}
            toggleFavorite={toggleFavorite}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
          />
      )}
      
      {currentPage === 'ai-chat' && <AIChat lang={lang} />}
      {currentPage === 'about' && <About lang={lang} />}
      {currentPage === 'contact' && <Contact lang={lang} />}
      {currentPage === 'profile' && (
        <ProfilePage 
          lang={lang} 
          setPage={handlePageChange} 
          currentUser={currentUser}
          setCurrentUser={setCurrentUser}
        />
      )}
      {currentPage === 'checkout' && (
        <Checkout 
          lang={lang}
          cart={cart}
          clearCart={clearCart}
          setPage={handlePageChange}
          currentUser={currentUser}
          setCurrentUser={setCurrentUser}
          setCart={handleSetCart}
        />
      )}
      {currentPage === 'cart-page' && (
        <CartPage 
          lang={lang}
          cart={cart}
          setCart={handleSetCart}
          removeFromCart={removeFromCart}
          clearCart={clearCart}
          setPage={handlePageChange}
          addToCart={addToCart}
          onOpenProductModal={handleOpenProductDetail}
        />
      )}
      {currentPage === 'admin' && currentUser?.email === 'fotoalaa21@gmail.com' && (
        <AdminDashboard lang={lang} setPage={handlePageChange} />
      )}
      {currentPage === 'favorites-page' && (
        <FavoritesPage 
          lang={lang}
          favorites={favorites}
          toggleFavorite={toggleFavorite}
          addToCart={addToCart}
          setPage={handlePageChange}
          onOpenProductModal={handleOpenProductDetail}
        />
      )}
      {currentPage === 'product-detail' && activeProduct && (
        <ProductPage 
          product={activeProduct}
          lang={lang}
          addToCart={addToCart}
          setPage={handlePageChange}
          onOpenProductModal={handleOpenProductDetail}
          prefilledWidth={prefilledWidth}
          prefilledHeight={prefilledHeight}
          currentUser={currentUser}
          setCurrentUser={setCurrentUser}
        />
      )}
      </div>

      <Footer lang={lang} setPage={handlePageChange} />

      {/* Global Smart Camera Measuring Tool Overlay */}
      {isCameraMeasurerOpen && (
        <div className="fixed inset-0 bg-slate-900/85 backdrop-blur-md z-[100] flex items-center justify-center p-3 animate-fade-in">
          <CameraMeasurer 
            lang={lang} 
            onClose={() => setIsCameraMeasurerOpen(false)} 
            onSelectProduct={(product, w, h) => {
              setPrefilledWidth(w);
              setPrefilledHeight(h);
              setActiveProduct(product);
              setCurrentPage('product-detail');
              setIsCameraMeasurerOpen(false);
            }} 
          />
        </div>
      )}

      {/* ⚙️ OptionSelectorModal Overlay Popup for Custom Products */}
      <AnimatePresence>
        {quickAddProduct && (
          <ProductDetailModal 
            product={quickAddProduct}
            lang={lang}
            onClose={() => setQuickAddProduct(null)}
            addToCart={(item) => {
              addToCart(item);
              setQuickAddProduct(null); // Dismiss instantly on success!
            }}
            currentUser={currentUser}
            setCurrentUser={setCurrentUser}
          />
        )}
      </AnimatePresence>

      {/* Cart Drawer */}
      <CartDrawer 
        isOpen={isCartOpen} 
        onClose={() => setIsCartOpen(false)} 
        cart={cart} 
        lang={lang}
        removeFromCart={removeFromCart}
        clearCart={clearCart}
        addToCart={addToCart}
        setPage={handlePageChange}
      />

      {/* Favorites Drawer */}
      <FavoritesDrawer 
        isOpen={isFavOpen}
        onClose={() => setIsFavOpen(false)}
        favorites={favorites}
        lang={lang}
        toggleFavorite={toggleFavorite}
        onOpenModal={handleOpenProductDetail}
      />

      {/* Floating Scroll Top Button */}
      {showScrollTop && (
        <div className="fixed bottom-24 right-6 z-40">
          <button 
            onClick={scrollToTop}
            className="bg-blue-600 text-white w-12 h-12 rounded-full shadow-lg flex items-center justify-center text-lg hover:bg-blue-700 transition hover:-translate-y-1 animate-fade-in"
          >
            <i className="fas fa-arrow-up"></i>
          </button>
        </div>
      )}

      {/* 📝 First-Time Supplementary Profile Details Modal */}
      {currentUser && currentUser.isNewUser && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[9999] flex items-center justify-center p-4 overflow-y-auto animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-slate-200/95 shadow-2xl p-5 md:p-8 max-w-xl w-full my-4 space-y-5 animate-scale-up max-h-[90vh] overflow-y-auto text-start">
            
            {/* Header */}
            <div className="text-center space-y-2 border-b border-slate-100 pb-4">
              <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center text-2xl mx-auto border border-blue-100 shadow-xs">
                👤
              </div>
              <h2 className="text-xl md:text-2xl font-black text-[#203a54] tracking-tight">
                {lang === 'ar' ? 'استكمال بيانات الحساب' : 'Profil Bilgilerini Tamamla'}
              </h2>
              <p className="text-slate-500 text-xs leading-relaxed max-w-md mx-auto">
                {lang === 'ar' 
                  ? 'مرحباً بك! يرجى إدخال بياناتك الأساسية لنتمكن من شحن طلباتك وتسهيل التواصل معك وتفعيل الميزات الفاخرة.' 
                  : 'Hoş geldiniz! Siparişlerinizin sorunsuz teslim edilmesi ve hizmetlerimizden yararlanabilmeniz için lütfen bilgilerinizi doldurun.'}
              </p>
            </div>

            {/* Error & Success Messages */}
            {subSuccessMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-800 text-[11px] font-bold leading-relaxed flex items-start gap-2 animate-fade-in">
                <i className="fas fa-check-circle text-emerald-500 text-xs mt-0.5 shrink-0"></i>
                <span>{subSuccessMsg}</span>
              </div>
            )}

            {subErrorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-rose-800 text-[11px] font-bold leading-relaxed flex items-start gap-2 animate-fade-in">
                <i className="fas fa-exclamation-circle text-rose-500 text-xs mt-0.5 shrink-0"></i>
                <span>{subErrorMsg}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSaveSupplementaryData} className="space-y-4">
              
              {/* Name & Phone */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'الاسم بالكامل / الشركة:' : 'Adı Soyadı / Şirket:'}
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
                      <i className="fas fa-user text-[11px]"></i>
                    </span>
                    <input
                      type="text"
                      required
                      placeholder={lang === 'ar' ? 'أحمد الجاسم' : 'Ahmet Yılmaz'}
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 outline-none focus:border-blue-600 focus:bg-white focus:ring-1 focus:ring-blue-600 transition text-xs text-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'رقم الهاتف (واتساب للتنبيهات):' : 'Telefon Numarası (WhatsApp):'}
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
                      <i className="fas fa-phone text-[11px]"></i>
                    </span>
                    <input
                      type="tel"
                      required
                      placeholder="05xxxxxxxxx"
                      value={subPhone}
                      onChange={(e) => setSubPhone(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 outline-none focus:border-blue-600 focus:bg-white focus:ring-1 focus:ring-blue-600 transition text-xs font-mono text-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* City & District */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'المدينة / الولاية:' : 'İl / Şehir:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={lang === 'ar' ? 'مثال: إسطنبول' : 'Örn: İstanbul'}
                    value={subCity}
                    onChange={(e) => setSubCity(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-xs">
                    {lang === 'ar' ? 'المنطقة / المحلة:' : 'İlçe / Semt:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={lang === 'ar' ? 'مثال: شيشلي' : 'Örn: Şişli'}
                    value={subDistrict}
                    onChange={(e) => setSubDistrict(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                  />
                </div>
              </div>

              {/* Geolocation Button and Address Textarea */}
              <div className="border-t border-slate-100 pt-3">
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-slate-700 font-bold text-xs">
                    {lang === 'ar' ? '📍 عنوان التسليم بالتفصيل:' : '📍 Detaylı Teslimat Adresi:'}
                  </label>
                  
                  {/* Locate Me Button using Geolocation API */}
                  <button
                    type="button"
                    onClick={handleAutoLocateSub}
                    disabled={isLocatingSub}
                    className="text-[10px] font-extrabold text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 hover:bg-blue-100/80 px-2.5 py-1 rounded-lg transition active:scale-95 disabled:opacity-70 shrink-0"
                  >
                    {isLocatingSub ? (
                      <>
                        <i className="fas fa-spinner animate-spin"></i>
                        <span>{lang === 'ar' ? 'جاري التحديد...' : 'Belirleniyor...'}</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-crosshairs text-[9px]"></i>
                        <span>{lang === 'ar' ? 'تحديد موقعي التلقائي 🗺️' : 'Konumumu Bul 🗺️'}</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute top-3 left-3 text-slate-400">
                    <i className="fas fa-map-marker-alt text-xs"></i>
                  </span>
                  <textarea
                    required
                    rows={2}
                    placeholder={lang === 'ar' ? 'اسم الشارع، رقم البناء، الطابق، المحلة...' : 'Mahalle, Sokak, Bina No, Daire No...'}
                    value={subAddress}
                    onChange={(e) => setSubAddress(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 outline-none focus:border-blue-600 focus:bg-white focus:ring-1 focus:ring-blue-600 transition text-xs text-slate-800 resize-none"
                  />
                </div>
              </div>

              {/* Industry Selection */}
              <div>
                <label className="block text-slate-700 font-bold mb-1 text-xs">
                  {lang === 'ar' ? 'مجال العمل / النشاط التجاري:' : 'Sektör / Faaliyet Alanı:'}
                </label>
                <select
                  value={subIndustry}
                  onChange={(e) => setSubIndustry(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                >
                  <option value="">{lang === 'ar' ? '-- اختر مجال العمل --' : '-- Sektör Seçiniz --'}</option>
                  {(lang === 'ar' 
                    ? ['مطاعم ومقاهي', 'متاجر تجزئة وبوتيك', 'شركات إعلانية وتسويق', 'مكاتب تجارية وعقارات', 'طبية وعيادات', 'صالونات تجميل وحلاقة', 'أخرى']
                    : ['Restoran & Kafe', 'Mağaza & Butik', 'Reklam & Pazarlama', 'Emlak & Ofis', 'Sağlık & Medikal', 'Güzellik & Kuaför', 'Diğer']
                  ).map((ind, i) => (
                    <option key={i} value={ind}>{ind}</option>
                  ))}
                </select>
              </div>

              {/* Notification Toggle (WhatsApp) */}
              <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-100 rounded-xl mt-1">
                <div className="text-start pr-2">
                  <span className="text-[11px] font-bold text-slate-800 block">
                    {lang === 'ar' ? '🔔 تفعيل إشعارات واتساب الفورية' : '🔔 WhatsApp Bildirimlerini Etkinleştir'}
                  </span>
                  <span className="text-[9px] text-slate-400 mt-0.5 block leading-tight">
                    {lang === 'ar' ? 'تنبيهك مباشرة بتغيرات حالة التصميم والطباعة والشحن.' : 'Tasarım, baskı ve kargo güncellemelerini anında öğrenin.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSubNotificationsEnabled(!subNotificationsEnabled)}
                  className={`w-11 h-6 rounded-full transition-colors duration-300 relative focus:outline-none shrink-0 ${subNotificationsEnabled ? 'bg-[#10a37f]' : 'bg-slate-300'}`}
                >
                  <span className={`w-4 h-4 bg-white rounded-full absolute top-1 transition-transform duration-300 ${lang === 'ar' ? (subNotificationsEnabled ? 'left-1' : 'left-6') : (subNotificationsEnabled ? 'right-1' : 'right-6')}`} />
                </button>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-slate-100">
                {/* Logout / Cancel button */}
                <button
                  type="button"
                  onClick={handleCancelSupplementaryData}
                  disabled={isSubmittingSubForm}
                  className="sm:w-1/3 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-3 px-4 rounded-xl transition text-center text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <i className="fas fa-sign-out-alt text-xs"></i>
                  <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Çıkış Yap'}</span>
                </button>

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={isSubmittingSubForm}
                  className="flex-1 bg-[#203a54] hover:bg-[#152739] text-white font-black py-3 px-5 rounded-xl transition text-center text-xs flex items-center justify-center gap-2 shadow-md disabled:opacity-75 cursor-pointer"
                >
                  {isSubmittingSubForm ? (
                    <>
                      <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      <span>{lang === 'ar' ? 'جاري الحفظ والتهيئة...' : 'Kaydediliyor...'}</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-save"></i>
                      <span>{lang === 'ar' ? 'حفظ وتفعيل الحساب الفاخر' : 'Kaydet ve Devam Et'}</span>
                    </>
                  )}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* 🌐 Interactive, High-Fidelity Google Account Chooser Modal Overlay */}
      {isGoogleAuthModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[10000] flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-sm w-full p-6 md:p-7 space-y-6 animate-scale-up text-center">
            
            {/* Google Colorful Logo */}
            <div className="flex items-center justify-center gap-1 text-2xl font-black tracking-tight select-none">
              <span className="text-blue-500">G</span>
              <span className="text-red-500">o</span>
              <span className="text-yellow-500">o</span>
              <span className="text-blue-500">g</span>
              <span className="text-green-500">l</span>
              <span className="text-red-500">e</span>
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-800">
                {lang === 'ar' ? 'تسجيل الدخول باستخدام Google' : 'Google ile Giriş Yap'}
              </h3>
              <p className="text-xs text-slate-400">
                {lang === 'ar' ? 'للمتابعة إلى فوتو علاء الفاخرة' : 'Foto Alaa web sitesine devam etmek için'}
              </p>
            </div>

            {!showGoogleCustomForm ? (
              <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                
                {/* Account 1: User's Actual Email from Meta */}
                <button
                  type="button"
                  onClick={() => handleSelectGoogleAccount("fotoalaa21@gmail.com", "Foto Alaa")}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition text-start"
                >
                  <div className="w-10 h-10 rounded-full bg-blue-100 border border-blue-200 text-blue-700 flex items-center justify-center text-sm font-black shadow-xs uppercase">
                    FA
                  </div>
                  <div className="flex-grow min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">Foto Alaa</p>
                    <p className="text-[10px] text-slate-400 truncate">fotoalaa21@gmail.com</p>
                  </div>
                  <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200/50 rounded-md px-1.5 py-0.5 font-bold uppercase shrink-0">
                    {lang === 'ar' ? 'حسابك' : 'Senin'}
                  </span>
                </button>

                {/* Account 2: Representative Demo Account */}
                <button
                  type="button"
                  onClick={() => handleSelectGoogleAccount("alaa.company@gmail.com", "علاء للطباعة")}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition text-start"
                >
                  <div className="w-10 h-10 rounded-full bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center text-sm font-black shadow-xs uppercase">
                    AC
                  </div>
                  <div className="flex-grow min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">علاء للطباعة والإعلان</p>
                    <p className="text-[10px] text-slate-400 truncate">alaa.company@gmail.com</p>
                  </div>
                </button>

                {/* Add New Account Custom trigger */}
                <button
                  type="button"
                  onClick={() => setShowGoogleCustomForm(true)}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl border border-dashed border-slate-200 hover:border-blue-300 hover:bg-blue-50/20 transition text-start text-blue-600 font-bold"
                >
                  <div className="w-10 h-10 rounded-full bg-blue-50 border border-dashed border-blue-200 text-blue-600 flex items-center justify-center text-sm">
                    <i className="fas fa-user-plus text-xs"></i>
                  </div>
                  <span className="text-xs">
                    {lang === 'ar' ? 'استخدام حساب جوجل آخر...' : 'Başka bir Google hesabı kullan...'}
                  </span>
                </button>

              </div>
            ) : (
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  if (googleCustomEmail.trim() && googleCustomName.trim()) {
                    handleSelectGoogleAccount(googleCustomEmail.trim(), googleCustomName.trim());
                  }
                }}
                className="space-y-3.5 text-start"
              >
                {/* Custom Name */}
                <div>
                  <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                    {lang === 'ar' ? 'اسم المستخدم المقترح:' : 'Kullanıcı Adı:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="John Doe"
                    value={googleCustomName}
                    onChange={(e) => setGoogleCustomName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-500 focus:bg-white transition"
                  />
                </div>

                {/* Custom Email */}
                <div>
                  <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                    {lang === 'ar' ? 'البريد الإلكتروني للـ Google:' : 'Google E-Posta Adresi:'}
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="user@gmail.com"
                    value={googleCustomEmail}
                    onChange={(e) => setGoogleCustomEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-500 focus:bg-white transition"
                  />
                </div>

                {/* Custom Action buttons */}
                <div className="flex gap-2 pt-1.5">
                  <button
                    type="button"
                    onClick={() => setShowGoogleCustomForm(false)}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold py-2 px-3 rounded-lg transition"
                  >
                    {lang === 'ar' ? 'رجوع' : 'Geri'}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-2 px-3 rounded-lg transition"
                  >
                    {lang === 'ar' ? 'تسجيل دخول' : 'Giriş Yap'}
                  </button>
                </div>

              </form>
            )}

            {/* Google Notice Disclaimer */}
            <p className="text-[10px] text-slate-400 leading-normal border-t pt-3 border-slate-100 text-start">
              {lang === 'ar'
                ? 'للمتابعة، ستشارك Google اسمك وعنوان بريدك الإلكتروني وصورتك الشخصية مع Foto Alaa. يرجى مراجعة سياسة الخصوصية وبنود الخدمة.'
                : 'Devam etmek için Google, adınızı, e-posta adresinizi ve profil resminizi Foto Alaa ile paylaşacaktır. Lütfen gizlilik politikasını inceleyin.'}
            </p>

            {/* Cancel Button */}
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleCancelGoogleLogin}
                className="text-xs text-slate-500 hover:text-slate-800 font-bold px-4 py-1.5 hover:bg-slate-100 rounded-xl transition"
              >
                {lang === 'ar' ? 'إلغاء' : 'İptal'}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastShow && (
        <div 
          key={toastKey}
          className="fixed inset-0 flex items-center justify-center z-[10000] p-4 pointer-events-none font-sans"
        >
          <div className="bg-slate-900/95 backdrop-blur-md border border-emerald-500/30 shadow-2xl rounded-2xl p-5 flex flex-col items-center justify-center text-center max-w-xs animate-toast-center pointer-events-auto ring-4 ring-emerald-500/10">
            <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center justify-center text-2xl mb-3">
              ✅
            </div>
            <p className="text-sm font-bold text-white leading-relaxed">
              {lang === 'ar' ? 'تم إضافته بنجاح!' : 'Başarıyla Eklendi!'}
            </p>
            <p className="text-[11px] text-slate-300 leading-normal mt-1.5 break-words max-w-full">
              {toastMsg.replace('✅ ', '')}
            </p>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (Trendyol style) */}
      <BottomNavigation
        lang={lang}
        currentPage={currentPage}
        setCurrentPage={setCurrentPage}
        cartCount={cart.reduce((sum, item) => sum + item.quantity, 0)}
        favoritesCount={favorites.length}
      />

      {/* Persistent Smart AI Assistant Widget */}
      {currentUser && <FloatingAIChat lang={lang} />}
    </div>
  );
};

export default App;
