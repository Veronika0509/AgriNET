import {
  IonButton,
  IonContent,
  IonPage,
  IonIcon,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  useIonToast,
} from '@ionic/react';
import { useHistory } from 'react-router-dom';
import { logOutOutline } from 'ionicons/icons';
import { useEffect } from 'react';
import axios from 'axios';
import s from './style.module.css';
import { useAppContext } from '../../context/AppContext';
import { getSiteList } from '../Map/data/getSiteList';
import { BASENAME } from '../../utils/url';

interface MenuProps {
  setPage: React.Dispatch<React.SetStateAction<number>>;
  userId: number;
  onBeforeNavigateToInfo?: () => void;
}

const Menu: React.FC<MenuProps> = (props) => {
  const history = useHistory();
  const { logout, setSiteList, pushToNavigationHistory } = useAppContext();
  const [present] = useIonToast();

  // Get username from localStorage
  const userData = localStorage.getItem('userData');
  const username = userData ? JSON.parse(userData).name : 'User';

  // Guard: redirect to login if user is not authenticated
  useEffect(() => {
    if (Number(props.userId) === 0) {
      history.replace('/login');
    }
  }, [props.userId, history]);

  const navigateToMap = () => {
    props.setPage(1);
  };

  const navigateToComments = () => {
    props.setPage(5);
  };

  const navigateToAddUnit = () => {
    props.setPage(6);
  };

  const navigateToInfo = () => {
    const currentPath = window.location.pathname.replace(BASENAME, '');
    pushToNavigationHistory(currentPath, 0);
    (window as any).__infoFromMenu = true;
    props.onBeforeNavigateToInfo?.();
    props.setPage(0);
    history.push('/info');
  };

  const navigateToDataList = () => {
    props.setPage(7);
  };

  const navigateToAlarms = () => {
    props.setPage(8);
  };

  const handleLogout = () => {
    logout();
    history.replace('/login');
    // Push extra /login entries so back swipes hit /login, not /menu
    window.history.pushState(null, '', BASENAME + '/login');
    window.history.pushState(null, '', BASENAME + '/login');
  };

  // Fetch site list when menu page loads
  useEffect(() => {
    const fetchSiteList = async () => {
      if (!props.userId) {
        return;
      }

      const sites = await getSiteList(props.userId);

      // Check if API call failed
      if ("success" in sites && sites.success === false) {
        console.error("[MENU] Failed to load sites:", sites.error);
        present({
          message: sites.error,
          duration: 5000,
          color: "danger",
          position: "top",
          buttons: ["Dismiss"],
        });
        // Set empty array to prevent crashes
        setSiteList([]);
        return;
      }

      // API call successful
      setSiteList(sites.data);
    };

    fetchSiteList();
  }, [props.userId, setSiteList, present]);

  // Fetch and log user site groups when menu page loads
  useEffect(() => {
    const fetchSiteGroups = async () => {
      if (!props.userId) return;

      try {
        await axios.get('https://app.agrinet.us/api/add-unit/user-site-groups', {
          params: {
            userId: props.userId,
          },
        });
      } catch (error) {
        console.error('Error fetching user site groups:', error);
      }
    };

    fetchSiteGroups();
  }, [props.userId]);

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{username}</IonTitle>
          <IonButtons slot="end">
            <IonButton fill="clear" onClick={handleLogout}>
              Logout
              <IonIcon slot="end" icon={logOutOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className={s.content}>
        <div className={s.container}>
          <div className={s.menuGrid}>
            <div className={s.menuRow}>
              <IonButton
                className={s.menuBlock}
                onClick={navigateToMap}
              >
                Map
              </IonButton>
              <IonButton
                className={s.menuBlock}
                onClick={navigateToComments}
              >
                Comments
              </IonButton>
            </div>
            <div className={s.menuRow}>
              <IonButton
                className={s.menuBlock}
                onClick={navigateToAddUnit}
              >
                Add Unit
              </IonButton>
              <IonButton
                className={s.menuBlock}
                onClick={navigateToDataList}
              >
                Data List
              </IonButton>
            </div>
            <div className={s.menuRow}>
              <IonButton
                className={s.menuBlock}
                onClick={navigateToAlarms}
              >
                Alarms
              </IonButton>
              <IonButton
                className={s.menuBlock}
                onClick={navigateToInfo}
              >
                AgriNET Contact
              </IonButton>
            </div>
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};

export default Menu;
