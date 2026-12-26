from main import get_connection


def main():
    connection = None

    try:
        connection = get_connection("NASA_FireDB_Advanced")
        print("SQL Server Connected Successfully!")

        cursor = connection.cursor()
        cursor.execute("SELECT DB_NAME()")
        print("Database:", cursor.fetchone()[0])
    except Exception as error:
        print("Connection Failed:", error)
    finally:
        if connection is not None:
            connection.close()


if __name__ == "__main__":
    main()
