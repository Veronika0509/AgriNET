import axios from "axios";

export const getTempMainChartData = async (present: (options: { message: string; duration?: number; position?: string; color?: string }) => void, sensorId: string, userId: string | number, daysProp?: number, endDateProp?: string): Promise<any> => {
  const showErrorMessage = () => {
    present({
      message: 'Standby: Data is being re routed',
      duration: 5000,
      position: 'bottom',
      color: "danger"
    });
  };
  if (daysProp && endDateProp) {
    try {
      return await axios.get(`https://app.agrinet.us/api/chart/temp?sensorId=${sensorId}&days=${daysProp}&endDate=${endDateProp}`, {
        headers: {
          'accept': 'application/json, text/plain, */*',
          'accept-language': 'en-US,en-GB;q=0.9,en;q=0.8,de;q=0.7,es;q=0.6,ru;q=0.5',
          'user': userId
        }
      });
    } catch (error) {
      showErrorMessage()
    }
  } else {
    // A dead (skull) unit has nothing in the last 14 days, and the server ignores endDate
    // for this endpoint, so widen the window until the unit's last readings show up.
    let response: any;
    for (const days of [14, 30, 90, 365]) {
      response = await axios.get(`https://app.agrinet.us/api/chart/temp?sensorId=${sensorId}&days=${days}`, {
        headers: {
          'accept': 'application/json, text/plain, */*',
          'accept-language': 'en-US,en-GB;q=0.9,en;q=0.8,de;q=0.7,es;q=0.6,ru;q=0.5',
          'user': userId
        }
      })
      if (response?.data?.data?.length) break
    }
    return response
  }
};